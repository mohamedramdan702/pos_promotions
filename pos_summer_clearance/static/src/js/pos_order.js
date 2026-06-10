/** @odoo-module */

import { PosOrder } from "@point_of_sale/app/models/pos_order";
import { PosOrderline } from "@point_of_sale/app/models/pos_order_line";
import { PosConfig } from "@point_of_sale/app/models/pos_config";
import { PosStore } from "@point_of_sale/app/services/pos_store";
import { patch } from "@web/core/utils/patch";

/**
 * Checks whether a product belongs to the Summer Clearance eligible category.
 * Uses the backend product.category hierarchy (parentCategories).
 */
function isSummerClearanceProduct(product, promo) {
    if (!promo || !promo.category_id || !product) return false;

    // parentCategories traverses categ_id up to the root
    if (product.parentCategories && product.parentCategories.length > 0) {
        return product.parentCategories.includes(promo.category_id);
    }

    // Fallback: direct categ_id match
    const categId = product.categ_id?.id ?? product.categ_id;
    return categId === promo.category_id;
}

/** ---------- Patch PosConfig – carry summer_promo from server data ------------ */
patch(PosConfig.prototype, {
    setup(vals) {
        super.setup(...arguments);
        this.summer_promo = vals.summer_promo || false;
    }
});

/** ---------- Patch PosOrder -------------------------------------------------- */
patch(PosOrder.prototype, {

    getSummerDiscountRate() {
        const promo = this.config?.summer_promo;
        if (!promo || !promo.tiers || !promo.tiers.length) return 0;

        const summerLines = this.lines.filter(
            (line) => !line.is_reward_line && isSummerClearanceProduct(line.getProduct(), promo)
        );

        const totalQty = summerLines.reduce((sum, l) => sum + (l.getQuantity() || 0), 0);

        // Iterate tiers from highest to lowest to find the applicable discount
        const sortedTiers = [...promo.tiers].sort((a, b) => b.min_qty - a.min_qty);
        for (const tier of sortedTiers) {
            if (totalQty >= tier.min_qty) {
                return tier.discount;
            }
        }
        return 0;
    },

    updateSummerClearanceDiscount() {
        const promo = this.config?.summer_promo;
        if (!promo) return;

        const discount = this.getSummerDiscountRate();
        const summerLines = this.lines.filter(
            (line) => !line.is_reward_line && isSummerClearanceProduct(line.getProduct(), promo)
        );

        for (const line of summerLines) {
            // Force our discount regardless of what loyalty may have applied
            if (line.getDiscount() !== discount) {
                line.setDiscount(discount);
            }
        }
    },

    removeOrderline(line) {
        const result = super.removeOrderline(...arguments);
        this.updateSummerClearanceDiscount();
        return result;
    },
});

/** ---------- Patch PosOrderline – trigger recalc on quantity change ----------- */
patch(PosOrderline.prototype, {
    setQuantity(quantity, keep_price) {
        const result = super.setQuantity(...arguments);
        const order = this.order_id;  // capture before async
        if (order) {
            // Defer slightly so pos_loyalty finishes its own updates first
            Promise.resolve().then(() => {
                if (order) {
                    order.updateSummerClearanceDiscount();
                }
            });
        }
        return result;
    }
});

/** ---------- Patch PosStore – apply summer discount after each product add ---- */
patch(PosStore.prototype, {
    async addLineToCurrentOrder(vals, opts = {}, configure = true) {
        const line = await super.addLineToCurrentOrder(...arguments);
        const order = this.getOrder();
        if (order) {
            // Use setTimeout(0) so pos_loyalty reward computation finishes first
            setTimeout(() => {
                order.updateSummerClearanceDiscount();
            }, 0);
        }
        return line;
    }
});

