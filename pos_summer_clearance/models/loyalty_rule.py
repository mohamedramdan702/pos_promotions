from odoo import fields, models, api


class LoyaltyRule(models.Model):

    _inherit = 'loyalty.rule'

    # Enable Summer Clearance tiered discount for this rule
    is_summer_clearance_rule = fields.Boolean(
        string='Summer Clearance Tiered Discount',
        default=False,
        help='Enable automatic tiered discounts in POS based on quantity of matching products.'
    )

    # Dynamic tiers (replaces fixed tier1/tier2/tier3 fields)
    summer_tier_ids = fields.One2many(
        comodel_name='loyalty.rule.summer.tier',
        inverse_name='rule_id',
        string='Discount Tiers',
        help='List of discount tiers sorted by minimum quantity (ascending).'
    )
