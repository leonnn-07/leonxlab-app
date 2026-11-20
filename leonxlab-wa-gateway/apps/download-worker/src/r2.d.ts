interface R2ObjectBody {
  body: ReadableStream;
  size: number;
}

interface R2Bucket {
  get(key: string): Promise<R2ObjectBody | null>;
}
