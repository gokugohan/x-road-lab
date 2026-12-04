from django import template

register = template.Library()


@register.filter
def get(mapping, key):
    """{{ t|get:check.outcome }}: look up a key held in a variable."""
    return mapping.get(key, key)
