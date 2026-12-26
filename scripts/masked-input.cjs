const { createInterface } = require("node:readline/promises");
const { Writable } = require("node:stream");

module.exports = async function maskedInput(
  input,
  output,
  label = "Database password",
  visible = false,
) {
  if (!input.isTTY || !output.isTTY || !input.setRawMode) throw Error();
  const terminal = createInterface({
    input,
    terminal: true,
    historySize: 0,
    output: new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    }),
  });
  const paint = () => {
    const stars = "*".repeat(Array.from(terminal.line).length);
    output.write(
      "\r\x1b[2K" + label + ": " + (visible ? terminal.line : stars),
    );
  };
  const abort = new AbortController();
  terminal.once("SIGINT", () => abort.abort());
  terminal.once("close", () => abort.abort());
  input.on("keypress", paint);
  try {
    paint();
    return await terminal.question("", { signal: abort.signal });
  } finally {
    input.off("keypress", paint);
    terminal.close();
    output.write("\n");
  }
};
