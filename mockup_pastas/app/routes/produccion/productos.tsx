import { useInternalData } from "~/components/InternalDataProvider";
import ProductionDocument, { ProductionSection, productionDate } from "~/components/ProductionDocument";
import { SortableList } from "~/components/SortableRows";
import ModulePageHeader from "~/components/ModulePageHeader";
import FormalPageHeader from "~/components/FormalPageHeader";
import { CatalogField } from "~/components/InlineCatalog";
import { useProductionCatalogs } from "~/components/CatalogProvider";
import RecordPage, { RecordNotFound } from "~/components/RecordPage";
import { useRecordScreen } from "~/utils/useRecordScreen";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { codigo, formatCurrency, siguienteId, type Producto } from "~/data/produccion";
import { rowMotion, toast } from "~/components/motion";

const field = "mt-1 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100";
const labelClass = "block text-sm font-medium text-gray-700";
const filterClass = "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100";

export function ProductForm({ product, onCancel, onSave, recipeDraft }: { product: Producto | null; onCancel: () => void; onSave: (p: Producto) => void; recipeDraft?: { idReceta: number; nombre: string } }) {
  const { PRODUCTOS_PRODUCCION, RECETAS } = useInternalData("production");
  const { UNIDADES, TIPOS_PRODUCTO, SUBTIPOS_PRODUCTO } = useProductionCatalogs();
  const [id] = useState(product?.idProducto ?? siguienteId(PRODUCTOS_PRODUCCION.map((p) => p.idProducto)));
  const [nombre, setNombre] = useState(product?.nombre ?? "");
  const [tipo, setTipo] = useState(String(product?.idTipoProducto ?? ""));
  const [subtipo, setSubtipo] = useState(String(product?.idSubtipoProducto ?? ""));
  const subtipos = SUBTIPOS_PRODUCTO.filter(s => String(s.idTipoProducto) === tipo && (s.active || s.idSubtipoProducto === product?.idSubtipoProducto));
  const changeTipo = (value: string) => { setTipo(value); setSubtipo(""); };
  const [receta, setReceta] = useState(String(recipeDraft?.idReceta ?? product?.idReceta ?? ""));
  const [unidad, setUnidad] = useState(String(product?.idUnidad ?? ""));
  const [precio, setPrecio] = useState(product ? String(product.precio) : "");
  const [stock, setStock] = useState(product ? String(product.stockProducto) : "0");
  const [error, setError] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!nombre.trim() || !tipo || !receta || !unidad) return setError("Nombre, tipo, receta y unidad son obligatorios.");
    if (!subtipos.some(s => String(s.idSubtipoProducto) === subtipo)) return setError("Seleccioná un subtipo del tipo de producto elegido.");
    if (!(Number(precio) > 0)) return setError("Ingresá un precio mayor a cero.");
    if (stock === "" || Number(stock) < 0) return setError("El stock no puede ser negativo.");
    if (PRODUCTOS_PRODUCCION.some((p) => p.nombre.toLowerCase() === nombre.trim().toLowerCase() && p.idProducto !== id)) return setError("Ya existe un producto con ese nombre.");
    if (product && product.idReceta !== Number(receta) && !PRODUCTOS_PRODUCCION.some(p => p.idProducto !== id && p.idReceta === product.idReceta)) return setError("No podés dejar la receta anterior sin producto asociado. Primero asociá otro producto desde esa receta.");
    if (PRODUCTOS_PRODUCCION.some(p => p.idProducto !== id && p.idReceta === Number(receta) && p.idUnidad !== Number(unidad))) return setError("Los productos que comparten receta deben usar la misma unidad de rendimiento.");
    onSave({ idProducto: id, nombre: nombre.trim(), idTipoProducto: Number(tipo), idSubtipoProducto: Number(subtipo), idReceta: Number(receta), idUnidad: Number(unidad), precio: Number(precio), stockProducto: Number(stock) });
  }

  return (
    <RecordPage onBack={onCancel} isNew={!product || Boolean(recipeDraft)}>
      <FormalPageHeader className="flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-amber-800">Producción</p>
          <h1 className="text-2xl font-bold text-gray-900">{product ? "Editar producto" : "Formulario Nuevo Producto"}</h1>
          <p className="mt-1 text-sm text-gray-500">Los cambios quedan disponibles durante esta sesión.</p>
        </div>
      </FormalPageHeader>
      <form noValidate onSubmit={submit} className="space-y-5 p-5 sm:p-6">
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>Código
            <input value={codigo("PRO", id)} readOnly className={`${field} bg-gray-100`} />
          </label>
          <label className={labelClass}>Nombre <span className="text-rose-600">*</span>
            <input autoFocus required value={nombre} onChange={(e) => setNombre(e.target.value)} className={field} />
          </label>
          <label className={labelClass}>Tipo de producto <span className="text-rose-600">*</span>
            <CatalogField catalog="tipos-producto" onCreated={entry => changeTipo(entry.id)}><select required value={tipo} onChange={(e) => changeTipo(e.target.value)} className={field}>
              <option value="">Seleccionar...</option>
              {TIPOS_PRODUCTO.filter(item => item.active || item.idTipoProducto === product?.idTipoProducto).map((t) => <option key={t.idTipoProducto} value={t.idTipoProducto}>{t.tipo}</option>)}
            </select></CatalogField>
          </label>
          <label className={labelClass}>Subtipo <span className="text-rose-600">*</span>
            <CatalogField catalog="subtipos-producto" parentId={tipo || undefined} disabled={!tipo} onCreated={entry => { if (entry.parentId === tipo) setSubtipo(entry.id); }}><select required disabled={!tipo} value={subtipo} onChange={(e) => setSubtipo(e.target.value)} className={`${field} disabled:bg-gray-100`}>
              <option value="">{tipo ? "Seleccionar..." : "Elegí el tipo de producto"}</option>
              {subtipos.map((s) => <option key={s.idSubtipoProducto} value={s.idSubtipoProducto}>{s.subtipo}</option>)}
            </select></CatalogField>
          </label>
          <label className={labelClass}>Receta <span className="text-rose-600">*</span>
            <select required disabled={Boolean(recipeDraft)} value={receta} onChange={(e) => setReceta(e.target.value)} className={`${field} disabled:bg-gray-100`}>
              <option value="">Seleccionar...</option>
              {recipeDraft ? <option value={recipeDraft.idReceta}>{recipeDraft.nombre || "Receta en preparación"}</option> : RECETAS.map((r) => <option key={r.idReceta} value={r.idReceta}>{r.nombre}</option>)}
            </select>
          </label>
          <label className={labelClass}>Unidad <span className="text-rose-600">*</span>
            <CatalogField catalog="unidades" onCreated={entry => setUnidad(entry.id)}><select required value={unidad} onChange={(e) => setUnidad(e.target.value)} className={field}>
              <option value="">Seleccionar...</option>
              {UNIDADES.filter(item => item.active || item.idUnidad === product?.idUnidad).map((u) => <option key={u.idUnidad} value={u.idUnidad}>{u.unidad}</option>)}
            </select></CatalogField>
          </label>
          <label className={labelClass}>Precio (ARS) <span className="text-rose-600">*</span>
            <input type="number" min="0.01" step="0.01" required value={precio} onChange={(e) => setPrecio(e.target.value)} className={field} />
          </label>
          <label className={labelClass}>Stock <span className="text-rose-600">*</span>
            <input type="number" min="0" step="0.01" required value={stock} onChange={(e) => setStock(e.target.value)} className={field} />
          </label>
        </div>
        <div className="flex flex-col-reverse items-end gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:items-center sm:justify-end">
          <button type="button" onClick={onCancel} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-amber-600">Cancelar</button>
          <button type="submit" className="rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700">Guardar producto</button>
        </div>
      </form>
    </RecordPage>
  );
}

function ProductDetails({ product, onClose, onEdit }: { product: Producto; onClose: () => void; onEdit: () => void }) {
  const { getReceta, ORDENES_PRODUCCION } = useInternalData("production");
  const { getTipoProducto, getSubtipoProducto, formatCantidad } = useProductionCatalogs();
  const receta = getReceta(product.idReceta);
  const ordenes = ORDENES_PRODUCCION
    .filter((o) => o.detalle.some((d) => d.idProducto === product.idProducto))
    .sort((a, b) => b.fechaEmision.localeCompare(a.fechaEmision));

  return <ProductionDocument title="Ficha técnica de producto" name={product.nombre} code={codigo("PRO", product.idProducto)} onClose={onClose}
    actions={<button type="button" onClick={onEdit} className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">Editar producto</button>}
    metadata={[
      { label: "Tipo de producto", value: getTipoProducto(product.idTipoProducto) },
      { label: "Subtipo", value: getSubtipoProducto(product.idSubtipoProducto) },
      { label: "Unidad de venta", value: formatCantidad(1, product.idUnidad) },
      { label: "Precio de venta (ARS)", value: formatCurrency(product.precio) },
      { label: "Stock disponible", value: formatCantidad(product.stockProducto, product.idUnidad) },
      { label: "Receta asociada", value: receta ? <Link to={`/produccion/recetas?receta=${receta.idReceta}`}>{receta.nombre}</Link> : "Sin receta" },
    ]}>
    <ProductionSection title="Trazabilidad · Órdenes de producción">
      {ordenes.length ? <div className="production-document-table"><table><thead><tr><th scope="col">Orden / Lote</th><th scope="col">Emisión</th><th scope="col">Estado</th><th scope="col" className="numeric">Producción real</th></tr></thead><tbody>{ordenes.map(order => {
        const quantity = order.detalle.find(line => line.idProducto === product.idProducto)?.cantidadRealGenerada;
        return <tr key={order.idOrdenProduccion}><td><Link to={`/produccion/ordenes?orden=${order.idOrdenProduccion}`}>{codigo("OP", order.idOrdenProduccion, 4)}</Link><small>Lote {order.nmrLote}</small></td><td>{productionDate(order.fechaEmision)}</td><td>{order.estado}</td><td className="numeric">{quantity != null ? formatCantidad(quantity, product.idUnidad) : "Sin registrar"}</td></tr>;
      })}</tbody></table></div> : <p>Este producto todavía no figura en ninguna orden.</p>}
    </ProductionSection>
  </ProductionDocument>;
}

export default function Productos() {
  const { PRODUCTOS_PRODUCCION, getReceta } = useInternalData("production");
  const { TIPOS_PRODUCTO, getTipoProducto, getSubtipoProducto, formatCantidad } = useProductionCatalogs();
  const [products, setProducts] = useState(() => [...PRODUCTOS_PRODUCCION]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("Todos");
  const { editing, setEditing, selected, setSelected, closeScreen, missing, params } = useRecordScreen(products, item => item.idProducto, "producto");

  const filtered = useMemo(() => products.filter((p) => {
    const q = search.toLowerCase();
    return (!q || [codigo("PRO", p.idProducto), p.nombre, getSubtipoProducto(p.idSubtipoProducto), getReceta(p.idReceta)?.nombre ?? ""].some((v) => v.toLowerCase().includes(q))) &&
      (type === "Todos" || String(p.idTipoProducto) === type);
  }), [products, search, type]);

  useEffect(() => {
    if (editing === undefined && selected === null) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") { closeScreen(); }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [editing, selected]);

  function save(p: Producto) {
    const i = PRODUCTOS_PRODUCCION.findIndex((x) => x.idProducto === p.idProducto);
    if (i >= 0) PRODUCTOS_PRODUCCION[i] = p;
    else PRODUCTOS_PRODUCCION.unshift(p);
    toast(`${p.nombre} se ${i >= 0 ? "actualizó" : "agregó"} correctamente.`);
    setProducts([...PRODUCTOS_PRODUCCION]);
    setSelected(p);
  }

  if (missing) return <RecordNotFound onBack={closeScreen} />;
  if (editing !== undefined) return <ProductForm product={editing} onCancel={() => setEditing(undefined)} onSave={save} key={params.toString()} />;
  if (selected) return <ProductDetails key={params.toString()} product={selected} onClose={() => setSelected(null)} onEdit={() => { setEditing(selected); }} />;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <ModulePageHeader className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-amber-700">Producción</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-gray-900">Productos</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-500">Productos que elabora la fábrica, con su receta, precio y stock disponible.</p>
        </div>
      </ModulePageHeader>
      <div className="mt-5 flex justify-end"><button type="button" onClick={() => setEditing(null)} className="rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700">＋ Nuevo Producto</button></div>

      <section className="mt-7 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-gray-200 p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Listado de productos</h2>
            <p className="mt-1 text-sm text-gray-500">{filtered.length} {filtered.length === 1 ? "producto" : "productos"} encontrados</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:flex">
            <input aria-label="Buscar productos" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por código, nombre, subtipo o receta..." className={`${filterClass} w-full placeholder:text-gray-400 sm:w-64`} />
            <select aria-label="Filtrar por tipo" value={type} onChange={(e) => setType(e.target.value)} className={filterClass}>
              <option value="Todos">Todos los tipos</option>
              {TIPOS_PRODUCTO.map((t) => <option key={t.idTipoProducto} value={t.idTipoProducto}>{t.tipo}</option>)}
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <div aria-hidden="true" className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-xl text-gray-500">⌕</div>
            <h3 className="mt-4 font-semibold text-gray-900">No se encontraron productos</h3>
            <p className="mt-1 text-sm text-gray-500">Prueba con otro término o cambia los filtros.</p>
            <button type="button" onClick={() => { setSearch(""); setType("Todos"); }} className="mt-4 text-sm font-semibold text-amber-700 hover:text-amber-800">Limpiar filtros</button>
          </div>
        ) : (
          <>
            <SortableList
              rows={filtered}
              headerClassName="flex flex-wrap lg:grid lg:grid-cols-[1.5fr_1fr_1.2fr_1fr_1fr_1fr] items-center gap-2 lg:gap-5 border-b border-gray-200 bg-gray-50 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-gray-500"
              actionClassName="hidden lg:block text-center"
              newest="Código"
              columns={[
                [["Código", row => row.idProducto], "min-w-0 text-left", [["Nombre", row => row.nombre]]],
                [["Tipo", row => getTipoProducto(row.idTipoProducto)], "min-w-0 text-left lg:text-center", [["Subtipo", row => getSubtipoProducto(row.idSubtipoProducto)]]],
                [["Receta", row => getReceta(row.idReceta)?.nombre], "min-w-0 text-left lg:text-center"],
                [["Precio", row => row.precio], "min-w-0 text-left lg:text-center"],
                [["Stock", row => row.stockProducto], "min-w-0 text-left lg:text-center"],
                ["Acciones"],
              ]}
            >
              {mapRows => <div className="divide-y divide-gray-100">
                <AnimatePresence mode="popLayout">
                {mapRows((p, index) => {
                  return (
                    <motion.article key={p.idProducto} {...rowMotion(index)} className="grid min-w-0 grid-cols-2 items-center gap-x-4 gap-y-3 p-4 transition hover:bg-amber-50/30 lg:grid-cols-[1.5fr_1fr_1.2fr_1fr_1fr_1fr] lg:gap-5 lg:px-5">
                      <div className="col-span-2 min-w-0 text-left lg:col-span-1">
                        <p className="mb-1 text-xs font-medium text-gray-500">{codigo("PRO", p.idProducto)}</p>
                        <h3 className="break-words font-semibold leading-5 text-gray-900">{p.nombre}</h3>
                      </div>
                      <div className="min-w-0 text-left lg:text-center">
                        <p className="text-xs font-medium text-gray-500 lg:hidden">Tipo / Subtipo</p>
                        <p className="mt-1 break-words text-sm text-gray-900 lg:mt-0">{getTipoProducto(p.idTipoProducto)}</p>
                        <p className="break-words text-xs text-gray-500">{getSubtipoProducto(p.idSubtipoProducto)}</p>
                      </div>
                      <div className="min-w-0 text-left lg:text-center">
                        <p className="text-xs font-medium text-gray-500 lg:hidden">Receta</p>
                        <p className="mt-1 break-words text-sm text-gray-900 lg:mt-0">{getReceta(p.idReceta)?.nombre ?? "—"}</p>
                      </div>
                      <div className="min-w-0 text-left lg:text-center">
                        <p className="text-xs font-medium text-gray-500 lg:hidden">Precio</p>
                        <p className="mt-1 text-sm text-gray-900 lg:mt-0">{formatCurrency(p.precio)}</p>
                      </div>
                      <div className="flex flex-col items-start gap-1 lg:items-center">
                        <span className="text-xs font-medium text-gray-500 lg:hidden">Stock</span>
                        {p.stockProducto === 0
                          ? <span className="inline-flex rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800">Sin stock</span>
                          : <span className="text-sm text-gray-900">{formatCantidad(p.stockProducto, p.idUnidad)}</span>}
                      </div>
                      <div className="col-span-2 flex items-center justify-end gap-2 border-t border-gray-100 pt-2 lg:col-span-1 lg:justify-center lg:border-0 lg:pt-0">
                        <button type="button" onClick={() => setSelected(p)} className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-amber-600">Ver detalle</button>
                        <button type="button" onClick={() => setEditing(p)} className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-amber-600">Editar</button>
                      </div>
                    </motion.article>
                  );
                })}
                </AnimatePresence>
              </div>}
            </SortableList>
          </>
        )}
      </section>
    </div>
  );
}
