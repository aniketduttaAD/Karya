/** RFC 9457 problem details. `title` and `detail` are written for a business owner. */
export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly type: string,
    readonly title: string,
    readonly detail?: string,
    readonly fields?: { path: string; message: string }[],
  ) {
    super(title);
  }
}
