{
    'name': 'POS Summer Clearance Discount',
    'version': '19.0.1.0.0',
    'author': 'Mohamed Ramadan',
    'depends': ['point_of_sale', 'loyalty'],
    'data': [
        'security/ir.model.access.csv',
        'views/loyalty_rule_views.xml',
        'views/pos_config_views.xml',
    ],
    'assets': {
        'point_of_sale._assets_pos': [
            'pos_summer_clearance/static/src/js/pos_order.js',
            'pos_summer_clearance/static/src/js/handbag_promotion.js',
            'pos_summer_clearance/static/src/xml/pos_orderline.xml',
        ],
    },
    'installable': True,
    'application': False,
}
