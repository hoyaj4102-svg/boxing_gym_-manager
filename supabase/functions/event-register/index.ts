import { createSupabaseRpc, handleEventRegister } from "./handler.ts";

Deno.serve((req) =>
  handleEventRegister(req, {
    getEnv: (name) => Deno.env.get(name),
    rpc: createSupabaseRpc({
      getEnv: (name) => Deno.env.get(name),
      fetch: globalThis.fetch.bind(globalThis),
    }),
  })
);
