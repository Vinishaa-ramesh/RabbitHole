import "@testing-library/jest-dom";

// jsdom does not implement URL.createObjectURL — provide a stub.
if (typeof URL.createObjectURL === "undefined") {
  Object.defineProperty(URL, "createObjectURL", {
    writable: true,
    value: () => "blob:mock",
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    writable: true,
    value: () => {},
  });
}
