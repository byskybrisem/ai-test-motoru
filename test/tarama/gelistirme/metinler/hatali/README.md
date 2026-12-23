# Text utilities

String inputs are ASCII strings. All input objects and arrays are read-only from the caller perspective.

- `padNumber(n, width)`: Return n as decimal string with at least width digits; width >= 1, n >= 0.
- `countWords(text)`: Return number of space separated words; empty returns 0.
- `uniqueSorted(names)`: Return a new list of unique strings in ascending order.
- `initials(fullName)`: Return string of uppercase first letters of each word.
- `isShortCode(code)`: Return boolean; true when the code has 3 characters.
