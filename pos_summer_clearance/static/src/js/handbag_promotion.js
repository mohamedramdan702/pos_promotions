/** @odoo-module **/

import { patch } from "@web/core/utils/patch";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { ProductScreen } from "@point_of_sale/app/screens/product_screen/product_screen";

// ─── Promotion logic on PosStore ─────────────────────────────────────────────

patch(PosStore.prototype, {

    _getPromotion1Config() {
        const config = this.config;
        if (!config) return null;
        const rawCats = config.promotion1_category_ids || [];
        const categoryIds = [...rawCats].map(c => {
            if (typeof c === "number") return c;
            if (c && typeof c === "object") return c.id;
            return parseInt(c);
        }).filter(Boolean);
        if (!categoryIds.length) return null;
        return {
            categoryIds,
            minQty:      config.promotion1_min_qty      || 0,
            discountQty: config.promotion1_discount_qty || 0,
            discount:    config.promotion1_discount      || 0,
        };
    },

    _getLineCategId(line) {
        const categ = line.product_id?.categ_id;
        if (!categ) return null;
        if (typeof categ === "number") return categ;
        if (typeof categ === "object") return categ.id;
        return null;
    },

    applyHandbagPromotion() {
        const order = this.selectedOrder;
        if (!order || order._isPromoRebuild) return;

        const config = this._getPromotion1Config();
        if (!config) return;

        const { categoryIds, minQty, discountQty, discount } = config;

        order._isPromoRebuild = true;

        // STEP 1: merge all promo lines back into one per product+price
        const allLines = [...(order.lines || [])];
        const promoLines = allLines.filter(l => {
            const categId = this._getLineCategId(l);
            return categId && categoryIds.includes(categId);
        });

        if (!promoLines.length) {
            order._isPromoRebuild = false;
            return;
        }

        // Group by product_id + price_unit
        const mergedMap = new Map();
        for (const line of promoLines) {
            const key = `${line.product_id?.id}|${line.price_unit}`;
            if (!mergedMap.has(key)) {
                mergedMap.set(key, { line, totalQty: 0 });
            }
            mergedMap.get(key).totalQty += Math.floor(line.qty || 0);
        }

        // Delete duplicates, reset keeper to full qty + no discount
        for (const [, val] of mergedMap) {
            const { line, totalQty } = val;
            const dupes = promoLines.filter(l =>
                l.product_id?.id === line.product_id?.id &&
                l.price_unit === line.price_unit &&
                l !== line
            );
            for (const dupe of dupes) dupe.delete();
            line.update({ qty: totalQty, discount: 0 });
        }

        // STEP 2: recalculate on clean merged lines
        const cleanLines = [...(order.lines || [])].filter(l => {
            const categId = this._getLineCategId(l);
            return categId && categoryIds.includes(categId);
        });

        const unitPool = [];
        for (const line of cleanLines) {
            const qty = Math.floor(line.qty || 0);
            for (let i = 0; i < qty; i++) {
                unitPool.push({ line, price: line.price_unit || 0 });
            }
        }

        if (!unitPool.length) {
            order._isPromoRebuild = false;
            return;
        }

        unitPool.sort((a, b) => a.price - b.price);

        const isEligible      = unitPool.length >= minQty;
        const discountedUnits = isEligible ? Math.min(discountQty, unitPool.length) : 0;
        unitPool.forEach((unit, i) => { unit.discounted = i < discountedUnits; });

        const lineDiscountCount = new Map();
        for (const line of cleanLines) lineDiscountCount.set(line, 0);
        for (const unit of unitPool) {
            if (unit.discounted) {
                lineDiscountCount.set(unit.line, lineDiscountCount.get(unit.line) + 1);
            }
        }

        // STEP 3: apply
        for (const line of cleanLines) {
            const dc = lineDiscountCount.get(line) || 0;
            const tq = Math.floor(line.qty || 0);

            if (dc === 0) {
                line.update({ discount: 0 });
            } else if (dc === tq) {
                line.update({ discount: discount });
            } else {
                line.update({ qty: tq - dc, discount: 0 });
                this.models["pos.order.line"].create({
                    order_id:   order,
                    product_id: line.product_id,
                    qty:        dc,
                    price_unit: line.price_unit,
                    discount:   discount,
                    tax_ids:    line.tax_ids,
                });
            }
        }

        order._isPromoRebuild = false;
    },
});

// ─── Patch ProductScreen — actual click handler ───────────────────────────────

patch(ProductScreen.prototype, {
    async addProductToOrder(product, options) {
        await super.addProductToOrder(...arguments);
        this.pos.applyHandbagPromotion();
    },
});