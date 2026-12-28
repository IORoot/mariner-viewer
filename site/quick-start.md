# Quick start

Show a [Mariner](https://ioroot.github.io/mariner-docs/) diagram file on a web page.

## Get the script

[Download `mariner-viewer.js`](https://github.com/IORoot/mariner-viewer/releases/latest/download/mariner-viewer.js). It is the only file a site needs. It is about 3.5 MB, or 1.1 MB with gzip, so serve it compressed.

## Write a diagram

Copy `mariner-viewer.js` to your site. Beside it, save this as `network.mariner`:

<<< @/public/network.mariner{mariner}

The [Mariner docs](https://ioroot.github.io/mariner-docs/syntax/) explain the syntax.

## Add it to a page

Save this as `index.html` in the same folder:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Our network</title>
  <script src="mariner-viewer.js"></script>
</head>
<body>
  <mariner-viewer src="network.mariner"></mariner-viewer>
</body>
</html>
```

## Open it

The page has to come from a web server, because browsers don't let a page opened from disk read other files. To try it on your own machine:

```sh
npx serve .
```

The page shows this diagram:

<mariner-viewer src="/mariner-viewer/network.mariner"></mariner-viewer>

## Next

- [Set the size](/reference#size) of the viewer.
- [Update a diagram without a reload](/watch).
- See [what visitors can do](/looking-around).
