# Design

- **D1:** the logo is the walking Yeti, stored as 8 lines of block characters. The face logo was tested and loses its
  eyes and mouth at this size.
- **D2:** colors come from the 256-color palette, because it works in nearly every terminal without detection.
- **D3:** no banner or color library. The screen is one plain function.

Acceptance: the screen is checked by eye in a real terminal session, and the tests cover both requirements.
