# Desmoscript Built-in Reference

Every built-in has a docstring in the compiler metadata and a summary here. In the playground, function suggestions and the editor doc popup show these signatures and summaries. Built-in names cannot be reused for variables, functions, parameters, or update blocks.

## Trigonometry

| Name | Signature | Summary |
| --- | --- | --- |
| `sin` | `sin(x)` | Sine of an angle in radians. |
| `cos` | `cos(x)` | Cosine of an angle in radians. |
| `tan` | `tan(x)` | Tangent of an angle in radians. |
| `csc` | `csc(x)` | Cosecant: 1 / sin(x). |
| `sec` | `sec(x)` | Secant: 1 / cos(x). |
| `cot` | `cot(x)` | Cotangent: cos(x) / sin(x). |
| `arcsin` | `arcsin(x)` | Inverse sine: the angle whose sine is x. |
| `arccos` | `arccos(x)` | Inverse cosine: the angle whose cosine is x. |
| `arctan` | `arctan(x)` | Inverse tangent: the angle whose tangent is x. |
| `asin` | `asin(x)` | Alias for arcsin(x). |
| `acos` | `acos(x)` | Alias for arccos(x). |
| `atan` | `atan(x)` | Alias for arctan(x). |
| `arccsc` | `arccsc(x)` | Inverse cosecant. |
| `arcsec` | `arcsec(x)` | Inverse secant. |
| `arccot` | `arccot(x)` | Inverse cotangent. |
| `acsc` | `acsc(x)` | Alias for arccsc(x). |
| `asec` | `asec(x)` | Alias for arcsec(x). |
| `acot` | `acot(x)` | Alias for arccot(x). |

## Hyperbolic

| Name | Signature | Summary |
| --- | --- | --- |
| `sinh` | `sinh(x)` | Hyperbolic sine. |
| `cosh` | `cosh(x)` | Hyperbolic cosine. |
| `tanh` | `tanh(x)` | Hyperbolic tangent. |
| `csch` | `csch(x)` | Hyperbolic cosecant: 1 / sinh(x). |
| `sech` | `sech(x)` | Hyperbolic secant: 1 / cosh(x). |
| `coth` | `coth(x)` | Hyperbolic cotangent: cosh(x) / sinh(x). |
| `arcsinh` | `arcsinh(x)` | Inverse hyperbolic sine. |
| `arccosh` | `arccosh(x)` | Inverse hyperbolic cosine. |
| `arctanh` | `arctanh(x)` | Inverse hyperbolic tangent. |
| `asinh` | `asinh(x)` | Alias for arcsinh(x). |
| `acosh` | `acosh(x)` | Alias for arccosh(x). |
| `atanh` | `atanh(x)` | Alias for arctanh(x). |

## Powers and rounding

| Name | Signature | Summary |
| --- | --- | --- |
| `sqrt` | `sqrt(x)` | Square root of x. |
| `nthroot` | `nthroot(x, n)` | The n-th root of x. |
| `exp` | `exp(x)` | e raised to the power x. |
| `ln` | `ln(x)` | Natural logarithm of x. |
| `log` | `log(x)`, `log(x, base)` | Base-10 logarithm of x. |
| `log2` | `log2(x)` | Base-2 logarithm of x. |
| `log10` | `log10(x)` | Base-10 logarithm of x. |
| `abs` | `abs(x)` | Absolute value of x. |
| `floor` | `floor(x)` | Round x down to the nearest whole number. |
| `ceil` | `ceil(x)` | Round x up to the nearest whole number. |
| `round` | `round(x)`, `round(x, digits)` | Round x to the nearest whole number. |
| `sign` | `sign(x)` | Returns -1, 0, or 1 for the sign of x. |
| `mod` | `mod(a, b)` | Remainder of a divided by b. |
| `gcd` | `gcd(a, b)` | Greatest common divisor of a and b. |
| `lcm` | `lcm(a, b)` | Least common multiple of a and b. |
| `hypot` | `hypot(a, b)` | Length of the hypotenuse: sqrt(a^2 + b^2). |
| `min` | `min(a, b, ...)` | Smallest of one or more values. |
| `max` | `max(a, b, ...)` | Largest of one or more values. |
| `clamp` | `clamp(x, lo, hi)` | Limit x to the range lo to hi. |

## Lists and statistics

| Name | Signature | Summary |
| --- | --- | --- |
| `length` | `length(list)` | Number of items in a list. |
| `len` | `len(list)` | Alias for length(list). |
| `mean` | `mean(list)` | Average of the values in a list. |
| `median` | `median(list)` | Median of the values in a list. |
| `total` | `total(list)` | Sum of the values in a list. |
| `sort` | `sort(list)` | Sort a list from smallest to largest. |
| `unique` | `unique(list)` | Remove duplicate values from a list. |
| `shuffle` | `shuffle(list)` | Return a list in random order. |
| `stdev` | `stdev(list)` | Sample standard deviation of a list. |
| `stdevp` | `stdevp(list)` | Population standard deviation of a list. |
| `mad` | `mad(list)` | Mean absolute deviation of a list. |
| `var` | `var(list)` | Sample variance of a list. |
| `variance` | `variance(list)` | Alias for var(list). |
| `repeat` | `repeat(value, times)` | List with the value repeated the given number of times. |
| `join` | `join(list1, list2, ...)` | Join two or more lists into one list. |
| `cov` | `cov(list1, list2)` | Covariance of two lists. |
| `corr` | `corr(list1, list2)` | Correlation of two lists. |
| `quantile` | `quantile(list, p)` | Quantile of a list for probability p. |
| `quartile` | `quartile(list, q)` | Quartile of a list: 1, 2, 3, or 4. |
| `random` | `random()` | Random number between 0 and 1. |

## Matrices and vectors

| Name | Signature | Summary |
| --- | --- | --- |
| `transpose` | `transpose(M)` | Transpose a matrix or vector. |
| `det` | `det(M)` | Determinant of a square matrix. |
| `trace` | `trace(M)` | Sum of the values on the main diagonal. |
| `rank` | `rank(M)` | Rank of a matrix. |
| `rref` | `rref(M)` | Reduced row echelon form of a matrix. |
| `dot` | `dot(u, v)` | Dot product of two vectors. |
| `vector` | `vector(a, b, ...)` | Create a column vector from one or more numbers. |

## Special forms

| Name | Signature | Summary |
| --- | --- | --- |
| `sum` | `sum(list)`, `sum(expr, i, lo, hi)` | Sum of the values in a list. |
| `prod` | `prod(expr, i, lo, hi)` | Product notation: multiply expr for i from lo to hi. |

## Colors

| Name | Signature | Summary |
| --- | --- | --- |
| `rgb` | `rgb(r, g, b)` | Create a color from red, green, and blue channels (0-255). |
| `color` | `color(r, g, b)` | Alias for rgb(r, g, b). |
| `hsv` | `hsv(h, s, v)` | Create a color from hue (0-360), saturation (0-100), and value (0-100). |
| `mix` | `mix(a, b, t)` | Blend two colors; t from 0 to 1. |
| `lighten` | `lighten(c, t)` | Mix a color toward white by t (0-1). |
| `darken` | `darken(c, t)` | Mix a color toward black by t (0-1). |

## Constants

| Name | Signature | Summary |
| --- | --- | --- |
| `pi` | `pi` | Pi, about 3.14159. |
| `tau` | `tau` | Tau: 2 times pi. |
| `e` | `e` | Euler number, about 2.71828. |
| `inf` | `inf` | Infinity. |
| `infinity` | `infinity` | Alias for inf. |

## Adding your own function docs

Put a comment directly above a function to give it a docstring. The playground shows the signature and docstring in autocomplete and when the cursor is inside a function call.

```desmos
# Area of a circle with radius r.
fn circleArea(r) = pi * r^2

plot y = circleArea(2)
```

Both `#` and `//` comments work. A blank line between the comment and `fn` ends the docstring. Doc comments are ordinary comments for the compiler, so older saved compilers ignore them and the same file still works.
