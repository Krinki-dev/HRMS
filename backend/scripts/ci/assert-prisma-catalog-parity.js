'use strict';

const NATIVE_TYPE_MAP = Object.freeze({
  Uuid: 'uuid',
  VarChar: 'varchar',
  Char: 'bpchar',
  Text: 'text',
  Timestamptz: 'timestamptz',
  Timestamp: 'timestamp',
  Date: 'date',
  Time: 'time',
  SmallInt: 'int2',
  Integer: 'int4',
  BigInt: 'int8',
  Decimal: 'numeric',
  DoublePrecision: 'float8',
  Real: 'float4',
  Boolean: 'bool',
  Json: 'json',
  JsonB: 'jsonb',
  ByteA: 'bytea',
});

const SCALAR_TYPE_MAP = Object.freeze({
  String: 'text',
  DateTime: 'timestamp',
  Int: 'int4',
  BigInt: 'int8',
  Float: 'float8',
  Decimal: 'numeric',
  Boolean: 'bool',
  Json: 'jsonb',
  Bytes: 'bytea',
});

function expectedUdtName(field) {
  const nativeName = Array.isArray(field.nativeType) ? field.nativeType[0] : null;
  if (nativeName && NATIVE_TYPE_MAP[nativeName]) return NATIVE_TYPE_MAP[nativeName];
  return SCALAR_TYPE_MAP[field.type] || null;
}

async function assertPrismaCatalogParity(client, models, schema = 'public') {
  if (!client?.query || !Array.isArray(models)) {
    throw new TypeError('A PostgreSQL client and Prisma model metadata are required.');
  }

  const result = await client.query(`
    SELECT table_name, column_name, udt_name, is_nullable
    FROM information_schema.columns
    WHERE table_schema = $1
    ORDER BY table_name, ordinal_position
  `, [schema]);
  const columns = new Map(result.rows.map((row) => [
    row.table_name + '.' + row.column_name,
    row,
  ]));

  let checkedFields = 0;
  for (const model of models) {
    const tableName = model.dbName || model.name;
    for (const field of model.fields) {
      if (!['scalar', 'enum'].includes(field.kind) || field.type === 'Unsupported' || field.isList) continue;
      const columnName = field.dbName || field.name;
      const key = tableName + '.' + columnName;
      const column = columns.get(key);
      if (!column) throw new Error('Prisma catalog parity: missing PostgreSQL column ' + schema + '.' + key);

      const prismaRequired = field.isRequired === true;
      const postgresRequired = column.is_nullable === 'NO';
      if (prismaRequired !== postgresRequired) {
        throw new Error(
          'Prisma catalog parity: nullability mismatch for ' + schema + '.' + key
          + ' (Prisma required=' + prismaRequired + ', PostgreSQL NOT NULL=' + postgresRequired + ')'
        );
      }

      const expectedType = expectedUdtName(field);
      if (expectedType && column.udt_name !== expectedType) {
        throw new Error(
          'Prisma catalog parity: type mismatch for ' + schema + '.' + key
          + ' (Prisma expected=' + expectedType + ', PostgreSQL actual=' + column.udt_name + ')'
        );
      }
      checkedFields += 1;
    }
  }

  return { modelCount: models.length, checkedFields, schema };
}

module.exports = { assertPrismaCatalogParity, expectedUdtName };
