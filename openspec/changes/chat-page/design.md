# Design

- **D1:** one HTML page kept as a string in `core`, so it works on Node, on Bun and in the single-file program.
- **D2:** a content security policy allows only the page's own script and style, by hash, and requests to Yeti itself.
- **D3:** the page is served without a key, because it holds no data. Every request it makes goes through `/v1`, which
  checks the key.
- **D4:** off by default. A gateway should not serve a page nobody asked for.

## HTTP

`GET /chat`: 200 with HTML when started with `--chat`, otherwise 404. No key.
