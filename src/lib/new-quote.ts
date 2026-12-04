/**
 * Links to this hash open the New quote box on the customer page at once, with no trip to the server.
 * Kept out of new-quote-form.tsx: a constant exported from a "use client" file reaches server pages as a function
 * stub, which turned the New quote link into /customers/<id>function(){throw Error(...)} (404).
 */
export const NEW_QUOTE_HASH = "#new-quote";
