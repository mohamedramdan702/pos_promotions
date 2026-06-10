from odoo import models, api, fields


class PosConfig(models.Model):
    _inherit = 'pos.config'

    @api.model
    def _load_pos_data_read(self, records, config):
        read_records = super()._load_pos_data_read(records, config)
        if not read_records:
            return read_records

        # Find the first active loyalty rule with summer clearance enabled
        rule = self.env['loyalty.rule'].search([
            ('is_summer_clearance_rule', '=', True),
            ('product_category_id', '!=', False),
            ('program_id.active', '=', True),
        ], limit=1)

        summer_promo = False
        if rule and rule.summer_tier_ids:
            # Sort tiers by min_qty ascending so JS can iterate from lowest to highest
            tiers = rule.summer_tier_ids.sorted('min_qty')
            summer_promo = {
                'category_id': rule.product_category_id.id,
                'category_name': rule.product_category_id.name,
                'tiers': [
                    {'min_qty': t.min_qty, 'discount': t.discount}
                    for t in tiers
                ],
            }

        for record in read_records:
            record['summer_promo'] = summer_promo

        return read_records



    promotion1_category_ids = fields.Many2many(
        'product.category',
        'pos_config_promo1_category_rel',
        'config_id',
        'category_id',
        string='Promotion 1 Categories',
    )
    promotion1_min_qty = fields.Integer(
        string='Min Quantity (trigger)',
        default=3,
    )
    promotion1_discount_qty = fields.Integer(
        string='Qty to Discount (cheapest)',
        default=2,
    )
    promotion1_discount = fields.Float(
        string='Discount %',
        default=20,
    )


class PosSession(models.Model):
    _inherit = 'pos.session'

    def _load_pos_data(self, data):
        result = super()._load_pos_data(data)
        config = self.config_id
        pos_config_data = result.get('pos.config', {})
        records = pos_config_data.get('data', [])
        for rec in records:
            if rec.get('id') == config.id:
                rec['promotion1_category_ids'] = config.promotion1_category_ids.ids
                rec['promotion1_min_qty']       = config.promotion1_min_qty
                rec['promotion1_discount_qty']  = config.promotion1_discount_qty
                rec['promotion1_discount']      = config.promotion1_discount
        return result