# Update a diagram without a reload

Add [`watch`](/reference#watch) to read the file again every so many seconds:

```html
<mariner-viewer src="network.mariner" watch="5"></mariner-viewer>
```

Save a change to `network.mariner`, and every open page shows it within a few seconds.

## What visitors keep

A change keeps the visitor's camera, collapsed platforms, selection and chosen renderer. The exception is a camera that is new or changed in the file's [header](https://ioroot.github.io/mariner-docs/syntax/header#camera), which moves the view.

If the text of the file is the same as before, nothing is redrawn.

## When the file has a mistake

The last good diagram stays up, with the error over it. The same happens when the file can't be read. The error clears at the next read after the file is fixed.

## Choose an interval

The next read starts that many seconds after the last one has finished, so slow reads never overlap. Every open page asks the server for the file each time, so use a longer interval for a busy page or a diagram that rarely changes.
