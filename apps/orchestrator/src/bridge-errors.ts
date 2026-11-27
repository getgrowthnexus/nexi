/** The PC bridge is not connected (PC off, power cut, no internet). The job should wait and retry. */
export class BridgeOfflineError extends Error {
  constructor(message = "PC bridge is offline") {
    super(message);
    this.name = "BridgeOfflineError";
  }
}
