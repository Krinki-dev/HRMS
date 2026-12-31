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
    SELECT tc.constraint_name, tc.table_name AS local_table,
           ccu.table_name AS foreign_table,
           array_agg(kcu.column_name ORDER BY kcu.ordinal_position) AS local_columns,
           array_agg(ccu.column_name ORDER BY kcu.ordinal_position) AS foreign_columns
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_catalog = kcu.constraint_catalog
     AND tc.constraint_schema = kcu.constraint_schema
     AND tc.constraint_name = kcu.constraint_name
     AND tc.table_name = kcu.table_name
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_catalog = tc.constraint_catalog
     AND ccu.constraint_schema = tc.constraint_schema
     AND ccu.constraint_name = tc.constraint_name
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND tc.constraint_schema = $1
    GROUP BY tc.constraint_name, tc.table_name, ccu.table_name
  `, [schema]);
  const actualForeignKeys = new Set(foreignKeyResult.rows.map((row) =>
    [row.local_table, row.local_columns.join(','), row.foreign_table, row.foreign_columns.join(',')].join('|')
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
