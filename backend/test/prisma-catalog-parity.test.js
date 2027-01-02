'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertPrismaCatalogParity,
  expectedUdtName,
} = require('../scripts/ci/assert-prisma-catalog-parity');

test('Prisma native PostgreSQL scalar types map to catalog UDT names', () => {
  assert.equal(expectedUdtName({ type: 'String', nativeType: ['Uuid', []] }), 'uuid');
  assert.equal(expectedUdtName({ type: 'String', nativeType: ['VarChar', [256]] }), 'varchar');
  assert.equal(expectedUdtName({ type: 'DateTime', nativeType: ['Date', []] }), 'date');
  assert.equal(expectedUdtName({ type: 'DateTime', nativeType: ['Timestamptz', [6]] }), 'timestamptz');
  assert.equal(expectedUdtName({ type: 'Decimal', nativeType: ['Decimal', [12, 2]] }), 'numeric');
  assert.equal(expectedUdtName({ type: 'Boolean' }), 'bool');
});

test('catalog parity checks required fields, nullability and native SQL types', async () => {
  const models = [{
    name: 'sample_model',
    fields: [
      { name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] },
      { name: 'display_name', dbName: 'display_name', kind: 'scalar', type: 'String', isRequired: false, nativeType: ['VarChar', [80]] },
      { name: 'state', kind: 'enum', type: 'SampleState', isRequired: true },
      { name: 'relation', kind: 'object', type: 'other_model', isRequired: true },
    ],
  }];
  const client = {
    query: async (sql) => sql.includes('pg_constraint') ? { rows: [] } : ({
      rows: [
        { table_name: 'sample_model', column_name: 'id', udt_name: 'uuid', is_nullable: 'NO' },
        { table_name: 'sample_model', column_name: 'display_name', udt_name: 'varchar', is_nullable: 'YES' },
        { table_name: 'sample_model', column_name: 'state', udt_name: 'SampleState', is_nullable: 'NO' },
      ],
    }),
  };
  const result = await assertPrismaCatalogParity(client, models);
  assert.deepEqual(result, { modelCount: 1, checkedFields: 3, checkedRelations: 0, schema: 'public' });
});

test('catalog parity fails closed on a Prisma/PostgreSQL nullability mismatch', async () => {
  const client = {
    query: async () => ({
      rows: [{ table_name: 'sample_model', column_name: 'id', udt_name: 'uuid', is_nullable: 'YES' }],
    }),
  };
  await assert.rejects(
    assertPrismaCatalogParity(client, [{
      name: 'sample_model',
      fields: [{ name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] }],
    }]),
    /nullability mismatch/
  );
});

test('catalog parity fails closed on a Prisma/PostgreSQL type mismatch', async () => {
  const client = {
    query: async () => ({
      rows: [{ table_name: 'sample_model', column_name: 'id', udt_name: 'text', is_nullable: 'NO' }],
    }),
  };
  await assert.rejects(
    assertPrismaCatalogParity(client, [{
      name: 'sample_model',
      fields: [{ name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] }],
    }]),
    /type mismatch/
  );
});

test('catalog parity verifies Prisma owning relations against PostgreSQL foreign keys', async () => {
  const models = [
    {
      name: 'parent_model',
      fields: [{ name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] }],
    },
    {
      name: 'child_model',
      fields: [
        { name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] },
        { name: 'parent_id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] },
        { name: 'parent', kind: 'object', type: 'parent_model', relationFromFields: ['parent_id'], relationToFields: ['id'] },
      ],
    },
  ];
  const client = {
    query: async (sql) => sql.includes('pg_constraint') ? {
      rows: [{ local_table: 'child_model', local_columns: ['parent_id'], foreign_table: 'parent_model', foreign_columns: ['id'] }],
    } : {
      rows: [
        { table_name: 'parent_model', column_name: 'id', udt_name: 'uuid', is_nullable: 'NO' },
        { table_name: 'child_model', column_name: 'id', udt_name: 'uuid', is_nullable: 'NO' },
        { table_name: 'child_model', column_name: 'parent_id', udt_name: 'uuid', is_nullable: 'NO' },
      ],
    },
  };
  const result = await assertPrismaCatalogParity(client, models);
  assert.equal(result.checkedRelations, 1);
});

test('catalog parity fails closed when a Prisma owning relation has no PostgreSQL foreign key', async () => {
  const client = {
    query: async (sql) => sql.includes('pg_constraint') ? { rows: [] } : {
      rows: [
        { table_name: 'parent_model', column_name: 'id', udt_name: 'uuid', is_nullable: 'NO' },
        { table_name: 'child_model', column_name: 'id', udt_name: 'uuid', is_nullable: 'NO' },
        { table_name: 'child_model', column_name: 'parent_id', udt_name: 'uuid', is_nullable: 'NO' },
      ],
    },
  };
  await assert.rejects(
    assertPrismaCatalogParity(client, [
      { name: 'parent_model', fields: [{ name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] }] },
      { name: 'child_model', fields: [
        { name: 'id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] },
        { name: 'parent_id', kind: 'scalar', type: 'String', isRequired: true, nativeType: ['Uuid', []] },
        { name: 'parent', kind: 'object', type: 'parent_model', relationFromFields: ['parent_id'], relationToFields: ['id'] },
      ] },
    ]),
    /missing PostgreSQL foreign key/
  );
});
