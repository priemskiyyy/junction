# The URL grammar

Junction parses URLs with its own grammar, the same on Hermes, JavaScriptCore and browsers, instead of the platform's `URL`, which differs between engines and silently normalizes what an attacker controls. A pattern follows the same rules as the URLs it matches, and is parsed when the Junction is constructed.

## Shape

A URL is `scheme://authority path ?query #fragment`:

1. The scheme is compared case-insensitively. A URL without `//` after its scheme is refused.
2. The authority is `host` or `host:port`. The host is lowercased and may hold only ASCII letters, digits, dots, hyphens and underscores, so an internationalized host must arrive in punycode. User information (`user:secret@host`) refuses the URL.
3. An explicit default port equals no port: `:443` for HTTPS and `:80` for HTTP. Any other port must be the pattern's.
4. The path is split on `/`, and each segment is percent-decoded once, strictly.
5. The query is split on `&` into pairs, and each pair at its first `=`. A `+` reads as a space, then each part is decoded as the path is. Keys may repeat, in order.
6. The fragment is never routed.

## What refuses a URL

| The URL holds                                                              | Refused as                  |
| -------------------------------------------------------------------------- | --------------------------- |
| more than 8 192 characters                                                 | too long, before parsing    |
| a space, a control character or a backslash                                | unroutable, before parsing  |
| no `scheme://`                                                             | no scheme                   |
| `@` in its authority                                                       | credentials before its host |
| a host character other than a letter, digit, dot, hyphen or underscore     | an invalid host             |
| a port that is not 1 to 65 535                                             | an invalid port             |
| an invalid percent-escape or malformed UTF-8                               | an invalid encoding         |
| a segment that decodes to `.` or `..`                                      | a dot segment               |
| a segment that decodes to hold a slash, a backslash or a control character | an encoded separator        |

A control character is U+0000 to U+001F or U+007F to U+009F, so `%0A` and `%C2%85` both refuse a path. A query value may hold any character once it is decoded, a line break or a slash too, so the schema says what it may be.

A refused URL is `rejected` with `invalid-url` when its source has URL routes and no event route takes the input, and the issue names the rule it broke. On a source without URL routes, a refused URL is no error: only its event routes see the input. Because `%2F` and `%2e%2e` refuse the URL, a route parameter can never become a dot segment or smuggle a slash into an API path.

## Matching

- Literal segments compare case-sensitively, after decoding.
- A `:name` segment captures one nonempty segment. A name holds letters, digits and underscores, and starts with a letter or an underscore.
- An encoded colon in a pattern is text and never a parameter: `/people/%3Ame` matches the one segment `:me`, however the URL writes it.
- The number of segments must be equal, so a trailing slash makes a different path.
- The root path is the same with or without its slash.
- Hosts and ports compare exactly after lowercasing and default-port removal; there are no wildcards, so declare one route per host.

## Patterns

Anything the grammar refuses in a pattern throws `INVALID_CONFIGURATION` naming the route:

- a query or a fragment
- an empty segment other than a trailing slash
- a parameter that repeats
- a segment holding a colon that is not a whole parameter, such as `doc-:id` or `:document-id`
