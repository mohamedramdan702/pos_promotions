{
    'name': 'Promotion - Best Discount Pricelist',
    'version': '19.0.1.0.0',
    'category': 'Sales/Sales',
    'summary': 'Apply the rule with the highest discount when a product matches multiple pricelist rules',
    'depends': ['product', 'point_of_sale'],
    'assets': {
        'point_of_sale._assets_pos': [
            'promotion/static/src/js/product_template_accounting_patch.js',
        ],
    },
    'installable': True,
    'license': 'LGPL-3',
}
