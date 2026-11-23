import {
  CompiledQuery,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";

class Connection {
  constructor(client) {
    this.client = client;
  }

  async executeQuery(compiled) {
    const result = await this.client.query(compiled.sql, [
      ...compiled.parameters,
    ]);
    const affected = result.affectedRows;
    return {
      rows: result.rows ?? [],
      numAffectedRows: affected == null ? undefined : BigInt(affected),
    };
  }

  async *streamQuery() {
    throw new Error("streaming queries are not used");
  }
}

export class PgliteDialect {
  constructor(client) {
    this.client = client;
  }

  createAdapter() {
    return new PostgresAdapter();
  }

  createDriver() {
    const client = this.client;
    const connection = new Connection(client);
    let chain = Promise.resolve();
    return {
      async init() {},
      async acquireConnection() {
        const previous = chain;
        let release;
        chain = new Promise((resolve) => {
          release = resolve;
        });
        await previous;
        connection.release = release;
        return connection;
      },
      async beginTransaction(conn) {
        await conn.executeQuery(CompiledQuery.raw("begin"));
      },
      async commitTransaction(conn) {
        await conn.executeQuery(CompiledQuery.raw("commit"));
      },
      async rollbackTransaction(conn) {
        await conn.executeQuery(CompiledQuery.raw("rollback"));
      },
      async releaseConnection(conn) {
        conn.release?.();
      },
      async destroy() {
        await client.close();
      },
    };
  }

  createIntrospector(db) {
    return new PostgresIntrospector(db);
  }

  createQueryCompiler() {
    return new PostgresQueryCompiler();
  }
}
