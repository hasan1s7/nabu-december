declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    NABU_PLANNING_MEMBERS?: string;
  }
}
