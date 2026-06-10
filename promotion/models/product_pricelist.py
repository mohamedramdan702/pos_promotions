from odoo import api, fields, models


class ProductPricelist(models.Model):
    _inherit = 'product.pricelist'

    def _compute_price_rule(
        self, products, quantity, *, currency=None, uom=None,
        date=False, compute_price=True, **kwargs
    ):
        """Override: when multiple rules match the same product, pick the one
        giving the lowest final price (= biggest discount).

        Validity period is already enforced by _get_applicable_rules_domain
        (date_start / date_end filter), so every rule we see here is date-valid.

        IMPORTANT: we run the price comparison even when compute_price=False.
        The sale module calls _get_product_rule (compute_price=False) to *cache*
        the winning rule, then later calls _compute_price on that cached rule to
        get the actual price. If we returned the wrong rule here, the wrong price
        would be used on the sale order line.
        """
        self and self.ensure_one()
        currency = currency or self.currency_id or self.env.company.currency_id
        currency.ensure_one()

        if not products:
            return {}

        if not date:
            date = fields.Datetime.now()

        rules = self._get_applicable_rules(products, date, **kwargs)

        results = {}
        for product in products:
            product_uom = product.uom_id
            target_uom = uom or product_uom

            if target_uom != product_uom:
                qty_in_product_uom = target_uom._compute_quantity(
                    quantity, product_uom, raise_if_failure=False
                )
            else:
                qty_in_product_uom = quantity

            applicable_rules = [
                r for r in rules
                if r._is_applicable_for(product, qty_in_product_uom)
            ]

            if not applicable_rules:
                suitable_rule = self.env['product.pricelist.item']
                price = suitable_rule._compute_price(
                    product, quantity, target_uom,
                    date=date, currency=currency, **kwargs
                ) if compute_price else 0.0

            elif len(applicable_rules) == 1:
                suitable_rule = applicable_rules[0]
                price = suitable_rule._compute_price(
                    product, quantity, target_uom,
                    date=date, currency=currency, **kwargs
                ) if compute_price else 0.0

            else:
                # Multiple rules match — always compute prices to find the best rule,
                # even when compute_price=False (see docstring above).
                best_price = None
                suitable_rule = applicable_rules[0]
                for rule in applicable_rules:
                    try:
                        rule_price = rule._compute_price(
                            product, quantity, target_uom,
                            date=date, currency=currency, **kwargs
                        )
                    except Exception:
                        continue
                    if best_price is None or rule_price < best_price:
                        best_price = rule_price
                        suitable_rule = rule

                if compute_price:
                    price = best_price if best_price is not None else suitable_rule._compute_price(
                        product, quantity, target_uom,
                        date=date, currency=currency, **kwargs
                    )
                else:
                    price = 0.0

            results[product.id] = (price, suitable_rule.id)

        return results
