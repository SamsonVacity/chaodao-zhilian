"""
Domain Services

Business logic services:
- consistency_checker: Cross-chapter consistency validation
- bible/: Story bible management (sync, extract, validate)
"""
from .consistency_checker import ConsistencyChecker

__all__ = ["ConsistencyChecker"]
