# Shared item pictures

`items/<id>.jpg` (800 px) and `items/<id>-small.jpg` (160 px), one pair for each entry of
`packages/core/src/items/catalogue.ts`. Made with `api/scripts/make-item-pictures.ts`, and each
looked at before it was added. The API serves them at `/item-pictures/`. The app shows a basket for
an item that has none.
