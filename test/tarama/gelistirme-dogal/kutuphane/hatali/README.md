# Neighbourhood library loans

This small module (src/loans.js) handles book loans for a volunteer library.

## Borrowing

A member can have at most three books on loan at the same time. `canBorrow` tells the desk whether a member with a given number of active loans may take another book.

## Due dates

Every loan lasts fourteen days. `dueDate` takes the checkout day as a YYYY-MM-DD string and returns the due day in the same format.

## Fines

`lateFine` works out the fine for a late return. Each full day late costs 0.5 euro, and the fine is never more than the price of the book. Books returned on time or early cost nothing.

## Renewals

A loan can be renewed only once. `renew` returns a new loan with `renewed` set to true and its `due` date moved fourteen days later. Trying to renew a loan that was already renewed is refused with an error.
