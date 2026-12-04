import { useState } from "react";
import {
  Activity,
  Droplets,
  Microscope,
  ScanLine,
  Search,
  Settings2,
} from "lucide-react";
import {
  examinationModules,
  matchesExaminationModule,
  type ExaminationModule,
} from "./examinations";
import { Empty, ErrorState, Loading, Pager, useApp, useData } from "./ui";
import { DeleteMaster, type MasterKind } from "./DeleteMaster";

export function ExaminationModules() {
  const { go, createExam, allowed } = useApp();
  const catalog = useData("/catalog", undefined, true);
  const [module, setModule] = useState<ExaminationModule | null>(null);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [requestedPage, setPage] = useState(1);
  const [deleting, setDeleting] = useState<{
    kind: MasterKind;
    item: any;
  } | null>(null);
  const activeTests = (catalog.data?.tests ?? []).filter(
    (test: any) => test.active && test.category.active,
  );
  const moduleTests = activeTests.filter(
    (test: any) => module && matchesExaminationModule(test, module),
  );
  const tests = moduleTests.filter(
    (test: any) =>
      (!category || test.categoryId === category) &&
      (test.name + " " + test.code)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const page = Math.min(
    requestedPage,
    Math.max(1, Math.ceil(tests.length / 8)),
  );
  const selectedModule = examinationModules.find((item) => item.key === module);
  const icons = {
    blood: Droplets,
    laboratory: Microscope,
    radiology: ScanLine,
    other: Activity,
  };
  return (
    <section
      className="surface examination-modules"
      aria-label="Modul pemeriksaan tersedia"
    >
      {deleting && (
        <DeleteMaster
          {...deleting}
          catalog={catalog.data}
          close={() => setDeleting(null)}
          done={() => {
            setDeleting(null);
            setCategory("");
            catalog.reload();
          }}
        />
      )}
      <div className="section-heading">
        <div>
          <h2>Pilih pemeriksaan</h2>
          <p>
            Pilih tes yang tersedia, isi hasil, lalu ajukan penilaian dan
            verifikasi.
          </p>
        </div>
        {allowed("catalog.examinations.write") && (
          <button
            onClick={() =>
              go("master", undefined, false, { submodule: "tests" })
            }
          >
            <Settings2 size={16} /> Kelola master pemeriksaan
          </button>
        )}
      </div>
      {catalog.error ? (
        <ErrorState message={catalog.error} retry={catalog.reload} />
      ) : catalog.loading ? (
        <Loading />
      ) : (
        <>
          <div className="examination-module-grid">
            {examinationModules.map((item) => {
              const Icon = icons[item.key];
              const count = activeTests.filter((test: any) =>
                matchesExaminationModule(test, item.key),
              ).length;
              return (
                <button
                  key={item.key}
                  className="examination-module"
                  aria-expanded={module === item.key}
                  aria-controls="available-examinations"
                  onClick={() => {
                    setModule(module === item.key ? null : item.key);
                    setCategory("");
                    setSearch("");
                    setPage(1);
                  }}
                >
                  <Icon size={22} />
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                  <span>{count} tes tersedia</span>
                </button>
              );
            })}
          </div>
          <div id="available-examinations" hidden={!module}>
            {module && (
              <>
                <div className="section-heading">
                  <div>
                    <h3>{selectedModule?.label} tersedia</h3>
                    <p>
                      Tes baru mengikuti kategori dan jenis spesimen pada
                      master.
                    </p>
                  </div>
                </div>
                <div className="toolbar">
                  <label className="search-box">
                    <Search size={16} />
                    <input
                      aria-label="Cari pemeriksaan tersedia"
                      placeholder="Cari nama atau kode tes"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                    />
                  </label>
                  <select
                    aria-label="Kategori pemeriksaan tersedia"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Semua kategori</option>
                    {(catalog.data.categories ?? [])
                      .filter(
                        (item: any) =>
                          item.active &&
                          (moduleTests.some(
                            (test: any) => test.categoryId === item.id,
                          ) ||
                            (item.group === selectedModule?.group &&
                              !activeTests.some(
                                (test: any) => test.categoryId === item.id,
                              ))),
                      )
                      .map((item: any) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                  {category && allowed("catalog.examinations.write") && (
                    <button
                      onClick={() =>
                        setDeleting({
                          kind: "categories",
                          item: catalog.data.categories.find(
                            (item: any) => item.id === category,
                          ),
                        })
                      }
                    >
                      Hapus submodul
                    </button>
                  )}
                </div>
                {!tests.length ? (
                  <Empty>
                    Belum ada tes aktif yang cocok. Tambahkan tes melalui Master
                    Pemeriksaan atau ubah pencarian.
                  </Empty>
                ) : (
                  <div className="available-examination-list">
                    {tests.slice((page - 1) * 8, page * 8).map((test: any) => (
                      <div className="available-examination" key={test.id}>
                        <div>
                          <strong>{test.name}</strong>
                          <small>
                            {test.category.name} · {test.parameters.length}{" "}
                            parameter
                          </small>
                          <small>{test.code}</small>
                        </div>
                        <div className="button-row">
                          <button
                            className="primary"
                            aria-label={"Catat " + test.name}
                            onClick={() =>
                              createExam(undefined, test.categoryId, {
                                module,
                                testId: test.id,
                              })
                            }
                          >
                            Catat pemeriksaan
                          </button>
                          {allowed("catalog.examinations.write") && (
                            <button
                              aria-label={"Hapus tes " + test.name}
                              onClick={() =>
                                setDeleting({ kind: "tests", item: test })
                              }
                            >
                              Hapus tes
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <Pager
                  page={page}
                  total={tests.length}
                  limit={8}
                  onChange={setPage}
                />
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
