"""时长档位规则（DU-001..004）的套件入口。

规则实现与断言都在 ``selftest.test_duration_rules`` 里——那里是本仓库
lint 规则的既有归属（``test_gate_issues`` 同款写法）。但 ``selftest.main()``
按顺序跑，前面依赖 workspace 配置的用例在缺 ``DRAMA_SERVICE_KEY`` 的环境会
先抛异常，后面的根本轮不到。这里用一个薄壳把它挂进 ``unittest discover``，
保证时长规则进 CI 门禁。
"""
import unittest

import selftest


class DurationRulesTest(unittest.TestCase):
    def test_duration_rules(self):
        before = len(selftest.FAILED)
        selftest.test_duration_rules()
        self.assertEqual(selftest.FAILED[before:], [],
                         "时长规则断言失败：" + ", ".join(selftest.FAILED[before:]))


if __name__ == "__main__":
    unittest.main()
