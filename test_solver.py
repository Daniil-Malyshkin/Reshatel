# -*- coding: utf-8 -*-
"""Быстрые регрессионные тесты математического ядра (нужен sympy)."""
import unittest
import solver


class SolverRegressionTests(unittest.TestCase):
    def check_answer(self, task, expected):
        self.assertEqual(solver.solve_for_web(task)["answer"], expected, task)

    def test_linear(self):
        self.check_answer("2x + 3 = 11", "x = 4")

    def test_quadratic(self):
        self.check_answer("x^2 - 5x + 6 = 0", "x₁ = 2; x₂ = 3")

    def test_arbitrary_cubic_power(self):
        self.check_answer("x^3=8", "x = 2")

    def test_arbitrary_fourth_power(self):
        self.check_answer("x^4=16", "x = -2; x = 2")

    def test_negative_power(self):
        self.check_answer("x^-2=4", "x = -1/2; x = 1/2")

    def test_nth_root_keyboard_syntax(self):
        self.check_answer("root(3)(x)=2", "x = 8")

    def test_fractional_exponent_numeric(self):
        self.check_answer("16^(1/2)", "4")
        self.check_answer("8^(1/3)", "2")
        self.check_answer("2^(-3)", "1/8")

    def test_inline_superscript_powers(self):
        self.check_answer("2³", "8")
        self.check_answer("16¹⁄²", "4")
        self.check_answer("8¹⁄³", "2")
        self.check_answer("2⁻³", "1/8")
        self.check_answer("(-8)¹⁄³", "-2")

    def test_fractional_exponent_equations(self):
        self.check_answer("x^(1/2)=3", "x = 9")
        self.check_answer("x^(2/3)=4", "x = 8")

    def test_real_odd_root_of_negative_number(self):
        self.check_answer("(-8)^(1/3)", "-2")
        self.check_answer("(-8)^(-1/3)", "-1/2")

    def test_system(self):
        self.check_answer("x+y=6; x-y=2", "x = 4, y = 2")

    def test_inequality_unicode(self):
        self.check_answer("x ≤ 3", "(-∞; 3]")

    def test_fraction_latex(self):
        self.check_answer(r"\frac{1}{2}x=3", "x = 6")

    def test_root_unicode(self):
        self.check_answer("√(x)=3", "x = 9")

    def test_root_without_parentheses(self):
        self.check_answer("√9+1", "4")

    def test_logarithm(self):
        self.check_answer("log_2(x)=3", "x = 8")

    def test_trigonometry(self):
        self.assertIn("k ∈ ℤ", solver.solve_for_web("sin(x)=0")["answer"])

    def test_not_equal(self):
        self.check_answer("x≠2", "(-∞; 2) ∪ (2; ∞)")

    def test_parentheses_and_implicit_multiplication(self):
        self.check_answer("(x+1)(x-2)=0", "x₁ = -1; x₂ = 2")

    def test_fraction_with_x(self):
        self.check_answer(r"\frac{1}{2}x=3", "x = 6")

    def test_logarithm_with_x(self):
        self.check_answer("log(x)=2", "x = 100")

    def test_root_with_expression(self):
        self.check_answer("sqrt(x+1)=3", "x = 8")

    def test_trigonometry_with_interval(self):
        self.check_answer(
            "2sin^2(x)-3sin(x)+1=0\n0 <= x < 2*pi",
            "π/6; π/2; 5·π/6",
        )

    def test_interval_membership_closed(self):
        self.check_answer(
            "2sin^2(x)-3sin(x)+1=0\nx∈[0;2π]",
            "π/6; π/2; 5·π/6",
        )

    def test_interval_membership_open_left(self):
        self.check_answer("sin(x)=0\nx∈(0;π]", "π")

    def test_interval_membership_open_right(self):
        self.check_answer("cos(x)=1\nx∈[0;2π)", "0")

    def test_interval_membership_open_both(self):
        self.check_answer("x^2=1\nx∈(-1;1)", "решений нет")

    def test_interval_membership_negative_infinity(self):
        self.check_answer("x^2=1\nx∈(-∞;0]", "-1")

    def test_interval_membership_positive_infinity(self):
        self.check_answer("x^2=1\nx∈[0;∞)", "1")


    def test_inverse_trigonometry(self):
        self.check_answer("arcsin(x)=pi/2", "x = 1")
        self.check_answer("arccos(x)=pi/3", "x = 1/2")
        self.check_answer("arctg(x)=pi/4", "x = 1")

    def test_interval_template_negative_pi(self):
        self.check_answer("sin(x)=0\nx∈[-π;π]", "-π; 0; π")

    def test_interval_template_zero_to_pi(self):
        self.check_answer("cos(x)=0\nx∈[0;π]", "π/2")

    def test_linear_inequality(self):
        self.check_answer("x+2>5", "(3; ∞)")

    def test_no_real_roots(self):
        self.check_answer("x^2+1=0", "действительных решений нет")


if __name__ == "__main__":
    unittest.main(verbosity=2)
