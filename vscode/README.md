# Rive .riv preview and checks

Opens `.riv` files inside VS Code.

- **Play it.** The file runs in the official Rive web runtime. Pick an artboard, animation or state machine, change inputs and view model values, click on the canvas, and drag the time slider back and forth.
- **See what is broken.** Under the player is a list of problems in the file: references to things that are not there, states nothing leads to, inputs nothing uses, damaged bytes, oversized images.
- **It reloads when the file changes,** and stays on the artboard and animation you were looking at.

Everything runs on your machine. Nothing is sent anywhere and no Rive account is needed.

## Limits

- It is read-only. To change a file, use the [rive-mcp](https://github.com/ODU33104/rive-mcp) server this extension comes from.
- It draws with Rive's Canvas runtime. Some effects, such as feathering, only appear in the Rive Renderer. The list tells you when a file uses one.
- A file whose objects are their own ancestors is checked but not played, because playing it hangs the runtime.
- It does not run in VS Code for the Web.

## Build it from source

From the root of the rive-mcp repository:

```sh
npm ci
npm run build
npm run build:vscode
cd vscode
npx @vscode/vsce package --no-dependencies
```

Then choose **Extensions: Install from VSIX…** in VS Code.

## License

[FSL-1.1-MIT](https://github.com/ODU33104/rive-mcp/blob/main/LICENSE). The bundled Rive runtime is under the MIT license; see `THIRD_PARTY.txt`. This project is not affiliated with Rive, Inc.
