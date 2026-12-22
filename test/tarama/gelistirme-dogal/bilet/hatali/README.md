# Community theatre tickets

The ticket rules for our theatre live in src/tickets.js.

## Prices

The ticket price depends on the visitor's age. Children under 12 get in free. Visitors aged 65 or over pay half of the base price. Everyone else pays the full base price. `ticketPrice` returns the price for one visitor.

Staff usually round prices to whole euros at the till, but the module does not do this.

## Sales window

Tickets can be sold until 15 minutes before the show starts; after that the box office closes. `canSell` is given the number of minutes left until the start.

## Groups

Groups of ten or more people get 10% off the total. `groupTotal` returns the total for a group of a given size at a given unit price.

## Seats

Seat labels are the row letter followed by the seat number: row 1 is A, row 2 is B and so on, so row 2 seat 14 is B14. `seatLabel` builds the label from the row and seat numbers.
