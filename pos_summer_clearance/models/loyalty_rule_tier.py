from odoo import fields, models


class LoyaltyRuleSummerTier(models.Model):
    _name = 'loyalty.rule.summer.tier'
    _description = 'Summer Clearance Discount Tier'
    _order = 'min_qty asc'

    rule_id = fields.Many2one(
        comodel_name='loyalty.rule',
        string='Rule',
        required=True,
        ondelete='cascade',
    )
    min_qty = fields.Integer(
        string='Min Quantity',
        required=True,
        default=1,
        help='Minimum quantity of matching products to trigger this discount tier.',
    )
    discount = fields.Float(
        string='Discount (%)',
        required=True,
        default=5.0,
        digits=(5, 2),
        help='Discount percentage applied when the minimum quantity is reached.',
    )
