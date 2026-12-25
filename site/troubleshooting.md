# Fix a diagram that does not show

The viewer shows most problems in its own box. Start with what it says.

## "Could not read …"

The message names the file and the reason.

- **The page was opened from disk.** If its address starts with `file://`, open it through a web server instead, such as `npx serve .`.
- **The path is wrong.** A status such as `404` means there is no file there. A relative [`src`](/reference#src) starts at the page, not at the script.
- **The file is on another origin.** That server has to allow your page with an `Access-Control-Allow-Origin` header. The browser's console says when this is the cause.

## A message about the diagram's text

The file was read, but its text has a mistake. The Mariner docs explain the [errors](https://ioroot.github.io/mariner-docs/syntax/errors).

## Nothing at all

- **The script did not load.** Check the browser's console and the path in the `<script>` tag.
- **`src` is missing.** A viewer without one is empty.
- **The viewer has no height.** Look for CSS that overrides its [size](/reference#size).

## The wheel scrolls the page and does not zoom

The diagram is not active. [Click it first](/looking-around#activate-it).

## An icon is missing

An icon given as a URL is loaded from that address. If the page has a content security policy, allow the address in it.
