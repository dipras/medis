import { RecordsPage } from "./Records";
import { Empty, useApp } from "./ui";
import { useState } from "react";
import { DeleteMaster } from "./DeleteMaster";
export function CategoryModule({
  categoryId,
  group,
  catalog,
}: {
  categoryId: string;
  group: string;
  catalog: any;
}) {
  const { allowed, createExam, go } = useApp();
  const [deleting, setDeleting] = useState(false);
  const category = catalog?.categories.find((c: any) => c.id === categoryId);
  if (!category)
    return (
      <Empty>Kategori tidak ditemukan. Pilih submodul yang tersedia.</Empty>
    );
  const tests = catalog.tests.filter((t: any) => t.categoryId === categoryId);
  return (
    <>
      {deleting && (
        <DeleteMaster
          kind="categories"
          item={category}
          catalog={catalog}
          close={() => setDeleting(false)}
          done={() => {
            setDeleting(false);
            go("master", undefined, true, { submodule: "categories" });
          }}
        />
      )}
      <section className="surface">
        <div className="section-heading">
          <div>
            <h2>{category.name}</h2>
            <p>
              {tests.length} tes terkonfigurasi. Hasil memakai templat dan
              aturan rujukan masing-masing tes.
            </p>
          </div>
          <div className="button-row">
            {allowed("record.create") && category.active && (
              <button
                className="primary"
                onClick={() => createExam(undefined, categoryId)}
              >
                Catat tes kategori ini
              </button>
            )}
            {allowed("catalog.examinations.write") && (
              <button
                onClick={() =>
                  go("master", undefined, false, {
                    submodule: "tests",
                    categoryId,
                  })
                }
              >
                Kelola tes kategori
              </button>
            )}
            {allowed("catalog.examinations.write") && (
              <button
                className="danger-button"
                onClick={() => setDeleting(true)}
              >
                Hapus submodul
              </button>
            )}
          </div>
        </div>
        <details>
          <summary>Lihat tes dan templat kategori</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>TES / KODE</th>
                  <th>TEMPLAT / PARAMETER</th>
                  <th>METODE / SPESIMEN</th>
                  <th>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {tests.map((t: any) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.name}</strong>
                      <small>{t.code}</small>
                    </td>
                    <td>
                      {catalog.templates.find((x: any) => x.id === t.templateId)
                        ?.name ?? "Parameter tes"}
                      <small>
                        {t.parameters.map((p: any) => p.name).join(", ")}
                      </small>
                    </td>
                    <td>
                      {t.method ?? "Belum dikonfigurasi"}
                      <small>
                        {t.allowedSpecimens.join(", ") ||
                          "Tidak memerlukan spesimen"}
                      </small>
                    </td>
                    <td>
                      {t.active ? "Aktif" : "Nonaktif"} · v{t.version}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!tests.length && (
            <Empty>
              Belum ada tes. Administrator dapat menambahkan tes pada Master
              Data.
            </Empty>
          )}
        </details>
      </section>
      {allowed("medical.read") ? (
        <RecordsPage
          page={group}
          title={"Pemeriksaan " + category.name}
          preset={{
            categoryId,
          }}
        />
      ) : (
        <Empty>
          Akses hasil kategori ini memerlukan peran klinis. Katalog tetap dapat
          ditinjau sesuai kewenangan Anda.
        </Empty>
      )}
    </>
  );
}
