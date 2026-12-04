function toDocument(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    content: row.content,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createDocumentsRepository(db) {
  const statements = {
    all: db.prepare('SELECT * FROM documents ORDER BY updated_at DESC'),
    byId: db.prepare('SELECT * FROM documents WHERE id = ?'),
    byName: db.prepare('SELECT * FROM documents WHERE name = ? COLLATE NOCASE'),
    count: db.prepare('SELECT COUNT(*) AS total FROM documents'),
    countByCategory: db.prepare(
      'SELECT COUNT(*) AS total FROM documents WHERE category = ? COLLATE NOCASE',
    ),
    insert: db.prepare(`
      INSERT INTO documents (id, name, category, description, content, created_at, updated_at)
      VALUES (@id, @name, @category, @description, @content, @createdAt, @updatedAt)
    `),
    update: db.prepare(`
      UPDATE documents
         SET name = @name,
             category = @category,
             description = @description,
             content = @content,
             updated_at = @updatedAt
       WHERE id = @id
    `),
    remove: db.prepare('DELETE FROM documents WHERE id = ?'),
    deleteAll: db.prepare('DELETE FROM documents'),
    categories: db.prepare(`
      SELECT category, COUNT(*) AS document_count
        FROM documents
       GROUP BY category COLLATE NOCASE
       ORDER BY category COLLATE NOCASE
    `),
  };

  const listStmtWithCategory = db.prepare(`
    SELECT * FROM documents
     WHERE category = ? COLLATE NOCASE
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?
  `);
  const listStmt = db.prepare(`
    SELECT * FROM documents
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?
  `);

  return {
    all() {
      return statements.all.all().map(toDocument);
    },

    list({ limit, offset, category }) {
      const rows = category
        ? listStmtWithCategory.all(category, limit, offset)
        : listStmt.all(limit, offset);
      return rows.map(toDocument);
    },

    count(category) {
      const row = category
        ? statements.countByCategory.get(category)
        : statements.count.get();
      return row.total;
    },

    getById(id) {
      return toDocument(statements.byId.get(id));
    },

    getByName(name) {
      return toDocument(statements.byName.get(name));
    },

    create(document) {
      statements.insert.run(document);
      return this.getById(document.id);
    },

    update(id, fields) {
      statements.update.run({ id, ...fields });
      return this.getById(id);
    },

    remove(id) {
      return statements.remove.run(id).changes > 0;
    },

    deleteAll() {
      statements.deleteAll.run();
    },

    categories() {
      return statements.categories.all().map((row) => ({
        name: row.category,
        documentCount: row.document_count,
      }));
    },
  };
}
