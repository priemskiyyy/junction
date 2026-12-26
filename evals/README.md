# Do the skills help?

`run.mjs` gives an agent that has never seen this repository a small app and one ticket, with the skills of the package or without them. Tests that the agent does not see grade the work. `pnpm test:evals` proves that the ticket can be solved and that the app does not solve it by itself. The runs with agents are made by hand.

`tour-guides` asks for a source over a push service, and for what a press does. Several guides share one phone, some phones report the press that started the app twice, and a booking can still load while the next guide signs in. The ticket says how the service works, and not what follows from it.

## What came out

One round with a small model, two runs with the skills and two without.

| Ticket        | With the skills | Without them  |
| ------------- | --------------- | ------------- |
| `tour-guides` | 8 of 8, twice   | 8 of 8, twice |

So this ticket shows no difference. All four took the press id as the interaction key and not the message id, bound the press to its guide, kept it in the storage, and handed the booking over inside of `commit`. The two without the skills read the README of the package and its declarations, and say so. The names in the types lead there.

A better ticket would be one that somebody got wrong for real. Until there is one, nothing here says that the skills help, and nothing says that they do not.
