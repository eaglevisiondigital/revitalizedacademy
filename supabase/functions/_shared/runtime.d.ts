import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// The SDK declares the runtime class with a general inference result.
// Its normalized, mean-pooled embedding mode returns a numeric vector.
declare global {
  namespace Supabase.ai {
    interface Session {
      run(input: string, options: { mean_pool: true; normalize: true }): Promise<number[]>;
    }
  }
}
