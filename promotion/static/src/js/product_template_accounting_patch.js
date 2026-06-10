import { ProductTemplateAccounting } from "@point_of_sale/app/models/accounting/product_template_accounting";
import { patch } from "@web/core/utils/patch";
import { roundPrecision } from "@web/core/utils/numbers";
import { _t } from "@web/core/l10n/translation";

/**
 * Compute the final POS price that a single pricelist rule would produce.
 * Mirrors the rule-application logic in the original getPrice method.
 */
function _applyRule(rule, basePrice, standardPrice, pricelist, quantity, variant, productTmpl, models) {
    let price = basePrice;

    // Base price override
    if (rule.base === "pricelist" && rule.base_pricelist_id) {
        price = productTmpl.getPrice(rule.base_pricelist_id, quantity, 0, true, variant);
    } else if (rule.base === "standard_price") {
        price = standardPrice;
    }

    // Currency conversion: POS currency → pricelist currency
    const posCurrency = models["pos.config"].getFirst().currency_id;
    const plCurrency = pricelist.currency_id;
    const needsConversion = plCurrency && posCurrency && plCurrency.id !== posCurrency.id;
    if (needsConversion) {
        price *= plCurrency.rate / posCurrency.rate;
    }

    // Apply rule computation
    if (rule.compute_price === "fixed") {
        price = rule.fixed_price;
    } else if (rule.compute_price === "percentage") {
        price = price - price * ((rule.percent_price || 0) / 100);
    } else {
        // formula
        const priceLimit = price;
        price -= price * ((rule.price_discount || 0) / 100);
        if (rule.price_round) {
            price = roundPrecision(price, rule.price_round);
        }
        if (rule.price_surcharge) {
            price += rule.price_surcharge;
        }
        if (rule.price_min_margin) {
            price = Math.max(price, priceLimit + rule.price_min_margin);
        }
        if (rule.price_max_margin) {
            price = Math.min(price, priceLimit + rule.price_max_margin);
        }
    }

    // Convert back: pricelist currency → POS currency
    if (needsConversion) {
        price *= posCurrency.rate / plCurrency.rate;
    }

    return price;
}

patch(ProductTemplateAccounting.prototype, {
    /**
     * Override: collect every valid pricelist rule for this product (variant,
     * template, category, and global), compute the price each would give, and
     * return the lowest price (= biggest discount).
     *
     * The original method stops at the first rule it finds in priority order
     * (variant → template → category → global).  Here we evaluate ALL levels
     * so that, for example, a 30 % category rule beats a 25 % product rule.
     *
     * Validity period (date_start / date_end) is already enforced by the
     * Python _load_pos_data_domain, so every rule that arrives in the POS is
     * already date-valid.
     */
    getPrice(
        pricelist,
        quantity,
        price_extra = 0,
        recurring = false,
        variant = false,
        original_line = false,
        related_lines = []
    ) {
        if (recurring && !pricelist) {
            alert(
                _t(
                    "An error occurred when loading product prices. " +
                    "Make sure all pricelists are available in the POS."
                )
            );
        }

        const product = variant;
        const productTmpl = variant.product_tmpl_id || this;
        const standardPrice = variant ? variant.standard_price : this.standard_price;
        const basePrice = (variant ? variant.lst_price : this.list_price) + (price_extra || 0);

        if (!pricelist) {
            return basePrice;
        }

        if (original_line && original_line.isLotTracked() && product) {
            related_lines.push(
                ...original_line.order_id.lines.filter(
                    (line) => line.product_id.id === product.id
                )
            );
            quantity = related_lines.reduce((sum, line) => sum + line.getQuantity(), 0);
        }

        const isValidQty = (rule) => !rule.min_quantity || rule.min_quantity <= quantity;

        // ── Gather all valid rules from every level ───────────────────────
        const validRules = [];

        // 1. Variant rules
        if (product) {
            validRules.push(...pricelist.getRulesByProductId(product.id).filter(isValidQty));
        }

        // 2. Template rules
        validRules.push(...pricelist.getRulesByTmplId(productTmpl.id).filter(isValidQty));

        // 3. Category rules
        const categoryRuleIds = pricelist.getCategoryRulesIds(this.parentCategories);
        if (categoryRuleIds.length > 0) {
            validRules.push(
                ...this.models["product.pricelist.item"]
                    .readMany(categoryRuleIds)
                    .filter(isValidQty)
            );
        }

        // 4. Global rules
        const globalRuleIds = pricelist.getGlobalRulesIds();
        if (globalRuleIds.length > 0) {
            validRules.push(
                ...this.models["product.pricelist.item"]
                    .readMany(globalRuleIds)
                    .filter(isValidQty)
            );
        }

        if (validRules.length === 0) {
            return basePrice;
        }

        // ── Pick the rule that gives the lowest (best-discount) price ─────
        let bestPrice = null;
        for (const rule of validRules) {
            const candidate = _applyRule(
                rule, basePrice, standardPrice, pricelist,
                quantity, variant, productTmpl, this.models
            );
            if (bestPrice === null || candidate < bestPrice) {
                bestPrice = candidate;
            }
        }

        return bestPrice !== null ? bestPrice : basePrice;
    },
});
