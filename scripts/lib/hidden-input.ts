/** Reads a line from stdin without echoing it to the terminal -- for a password typed directly into a script. */
export function readHidden(promptText: string): Promise<string> {
  return new Promise((resolve, reject) => {
    process.stdout.write(promptText);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let input = "";

    const cleanup = () => {
      stdin.setRawMode(wasRaw ?? false);
      stdin.pause();
      stdin.removeListener("data", onData);
    };

    function onData(chunk: string) {
      switch (chunk) {
        case "\n":
        case "\r":
          cleanup();
          process.stdout.write("\n");
          resolve(input);
          break;
        case "\u0003": // Ctrl-C
          cleanup();
          process.stdout.write("\n");
          reject(new Error("Cancelled."));
          break;
        case "\u007f": // backspace
        case "\b":
          input = input.slice(0, -1);
          break;
        default:
          input += chunk;
          break;
      }
    }

    stdin.on("data", onData);
  });
}
