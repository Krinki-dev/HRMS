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

function normalizeColumnList(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch (_) {
      // PostgreSQL drivers may expose a native array literal; identifiers here
      // are simple catalog names, so a conservative fallback is sufficient.
      if (value.startsWith('{') && value.endsWith('}')) {
        return value.slice(1, -1).split(',').map((item) => item.replace(/^"|"$/g, ''));
      }
    }
  }
  return [];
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
  const modelByName = new Map(models.map((model) => [model.name, model]));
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

  const foreignKeyResult = await client.query(`
    SELECT con.conname AS constraint_name,
           local_rel.relname AS local_table,
           foreign_rel.relname AS foreign_table,
           json_agg(local_att.attname::text ORDER BY key_columns.ordinality) AS local_columns,
           json_agg(foreign_att.attname::text ORDER BY key_columns.ordinality) AS foreign_columns
    FROM pg_constraint con
    JOIN pg_class local_rel ON local_rel.oid = con.conrelid
    JOIN pg_namespace local_ns ON local_ns.oid = local_rel.relnamespace
    JOIN pg_class foreign_rel ON foreign_rel.oid = con.confrelid
    JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY
      AS key_columns(local_attnum, foreign_attnum, ordinality) ON TRUE
    JOIN pg_attribute local_att
      ON local_att.attrelid = local_rel.oid AND local_att.attnum = key_columns.local_attnum
    JOIN pg_attribute foreign_att
      ON foreign_att.attrelid = foreign_rel.oid AND foreign_att.attnum = key_columns.foreign_attnum
    WHERE con.contype = 'f'
      AND local_ns.nspname = $1
    GROUP BY con.conname, local_rel.relname, foreign_rel.relname
  `, [schema]);
  const actualForeignKeys = new Set(foreignKeyResult.rows.map((row) =>
    [
      row.local_table,
      normalizeColumnList(row.local_columns).join(','),
      row.foreign_table,
      normalizeColumnList(row.foreign_columns).join(','),
    ].join('|')
  ));

  let checkedRelations = 0;
  for (const model of models) {
    const localTable = model.dbName || model.name;
    for (const relation of model.fields) {
      if (relation.kind !== 'object' || !relation.relationFromFields?.length || !relation.relationToFields?.length) continue;
      const targetModel = modelByName.get(relation.type);
      if (!targetModel) throw new Error('Prisma catalog parity: missing target model ' + relation.type + ' for ' + localTable + '.' + relation.name);
      const localColumns = relation.relationFromFields.map((name) => {
        const field = model.fields.find((candidate) => candidate.name === name);
        return field?.dbName || name;
      });
      const foreignColumns = relation.relationToFields.map((name) => {
        const field = targetModel.fields.find((candidate) => candidate.name === name);
        return field?.dbName || name;
      });
      const key = [
        localTable,
        localColumns.join(','),
        targetModel.dbName || targetModel.name,
        foreignColumns.join(','),
      ].join('|');
      if (!actualForeignKeys.has(key)) {
        throw new Error(
          'Prisma catalog parity: missing PostgreSQL foreign key for '
          + localTable + '(' + localColumns.join(',') + ') -> '
          + (targetModel.dbName || targetModel.name) + '(' + foreignColumns.join(',') + ')'
        );
      }
      checkedRelations += 1;
    }
  }

  return { modelCount: models.length, checkedFields, checkedRelations, schema };
}

module.exports = { assertPrismaCatalogParity, expectedUdtName };
