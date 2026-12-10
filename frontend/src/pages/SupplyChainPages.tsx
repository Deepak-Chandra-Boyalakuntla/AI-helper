import React, { useEffect, useState } from 'react';
import { Package, Plus, Warehouse } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiRequest } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export const InventoryManagementPage: React.FC = () => {
  const { addToast } = useApp();
  const [items, setItems] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('food');
  const [newQty, setNewQty] = useState(100);
  const [warehouseId, setWarehouseId] = useState(1);

  const load = async () => {
    try {
      const [inv, wh] = await Promise.all([apiRequest('/api/inventory'), apiRequest('/api/warehouses')]);
      setItems(inv.items || []);
      setWarehouses(wh.items || []);
      if (wh.items?.length) setWarehouseId(wh.items[0].id);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          warehouse_id: warehouseId,
          item_name: newName,
          category: newCategory,
          unit: 'kits',
          quantity_available: newQty,
          reorder_threshold: 50,
        }),
      });
      setNewName('');
      addToast('Inventory stock added to database', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const adjustStock = async (item: any, delta: number) => {
    try {
      await apiRequest(`/api/inventory/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity_available: Math.max(0, item.quantity_available + delta) }),
      });
      addToast(`Updated ${item.item_name} stock`, 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Warehouse className="w-6 h-6 text-indigo-400" />
          Relief Inventory & Warehouse Stock
        </h1>
        <p className="text-xs text-slate-400">Track food, water, medicines, first-aid, blankets, clothing, and shortages.</p>
      </div>

      <form onSubmit={addItem} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Warehouse</label>
          <select value={warehouseId} onChange={(e) => setWarehouseId(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs">
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.code}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Item Name</label>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="e.g., Baby Nutrition Packs" className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs" />
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Category</label>
          <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs">
            {['food', 'water', 'medicines', 'first_aid', 'blankets', 'clothing', 'emergency_supplies'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Quantity</label>
          <input type="number" min={0} value={newQty} onChange={(e) => setNewQty(Number(e.target.value))} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs" />
        </div>
        <button type="submit" className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold">
          <Plus className="w-3.5 h-3.5" /> Add Stock
        </button>
      </form>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-2">Item</th>
              <th className="py-2">Warehouse</th>
              <th className="py-2">Category</th>
              <th className="py-2">Available</th>
              <th className="py-2">Allocated</th>
              <th className="py-2">Status</th>
              <th className="py-2">Adjust</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {items.map((i) => (
              <tr key={i.id}>
                <td className="py-2.5 font-semibold text-white">{i.item_name}</td>
                <td className="py-2.5 text-slate-400">{i.warehouse_name}</td>
                <td className="py-2.5 uppercase text-slate-300">{i.category}</td>
                <td className="py-2.5 font-bold">{i.quantity_available} {i.unit}</td>
                <td className="py-2.5 text-slate-400">{i.quantity_allocated}</td>
                <td className="py-2.5">
                  {i.is_shortage ? (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">SHORTAGE</span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">OK</span>
                  )}
                </td>
                <td className="py-2.5 flex gap-1.5">
                  <button onClick={() => adjustStock(i, 25)} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700">+25</button>
                  <button onClick={() => adjustStock(i, -25)} className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700">-25</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const ORDER_STAGES = ['Requested', 'Approved', 'Packed', 'Dispatched', 'In Transit', 'Delivered'];

export const ReliefOrdersPage: React.FC = () => {
  const { addToast, lastEventTick } = useApp();
  const [orders, setOrders] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [form, setForm] = useState({ incident_id: '', item_id: '', quantity_requested: 25 });

  const load = async () => {
    try {
      const [ro, inc, inv, veh] = await Promise.all([
        apiRequest('/api/relief-orders'),
        apiRequest('/api/incidents'),
        apiRequest('/api/inventory'),
        apiRequest('/api/vehicles'),
      ]);
      setOrders(ro.items || []);
      setIncidents(inc.items || []);
      setItems(inv.items || []);
      setVehicles(veh.items || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [lastEventTick]);

  const createOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenItem = items.find((i) => i.id === Number(form.item_id)) || items[0];
    if (!chosenItem) return;
    try {
      await apiRequest('/api/relief-orders', {
        method: 'POST',
        body: JSON.stringify({
          incident_id: form.incident_id ? Number(form.incident_id) : null,
          warehouse_id: chosenItem.warehouse_id,
          item_id: chosenItem.id,
          item_name: chosenItem.item_name,
          quantity_requested: form.quantity_requested,
        }),
      });
      addToast('Relief order created!', 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const advanceOrder = async (order: any, nextStatus: string, vehicleId?: number) => {
    try {
      await apiRequest(`/api/relief-orders/${order.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, vehicle_id: vehicleId }),
      });
      addToast(`Order ${order.order_code} updated to ${nextStatus}`, 'success');
      load();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Package className="w-6 h-6 text-emerald-400" />
          Relief Order Management
        </h1>
        <p className="text-xs text-slate-400">
          Track relief pipeline: Requested → Approved → Packed → Dispatched → In Transit → Delivered.
        </p>
      </div>

      <form onSubmit={createOrder} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Incident (optional)</label>
          <select value={form.incident_id} onChange={(e) => setForm({ ...form, incident_id: e.target.value })} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs">
            <option value="">General Reserve</option>
            {incidents.map((i) => <option key={i.id} value={i.id}>{i.report_code} — {i.hazard_type}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Supply Item</label>
          <select value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs">
            {items.map((i) => <option key={i.id} value={i.id}>{i.item_name} ({i.quantity_available} avail)</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Quantity</label>
          <input type="number" min={1} value={form.quantity_requested} onChange={(e) => setForm({ ...form, quantity_requested: Number(e.target.value) })} className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs" />
        </div>
        <button type="submit" className="py-2 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold">
          Create Relief Order
        </button>
      </form>

      <div className="space-y-3">
        {orders.map((o) => {
          const idx = ORDER_STAGES.indexOf(o.status);
          const nextStage = idx >= 0 && idx < ORDER_STAGES.length - 1 ? ORDER_STAGES[idx + 1] : null;
          const availVeh = vehicles.find((v) => v.status === 'Available') || vehicles[0];
          return (
            <div key={o.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-cyan-400">{o.order_code}</span>
                  {o.incident_code && <span className="text-slate-400">({o.incident_code})</span>}
                  <StatusBadge value={o.status} />
                </div>
                <div className="font-semibold text-white text-sm">
                  {o.item_name} — Req: {o.quantity_requested} | Approved: {o.quantity_approved}
                </div>
                <div className="text-slate-400">
                  {o.warehouse_name} • Priority Score: {o.priority_score} {o.vehicle_code ? `• Vehicle: ${o.vehicle_code}` : ''}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {nextStage && (
                  <button
                    onClick={() => advanceOrder(o, nextStage, nextStage === 'Dispatched' && !o.vehicle_id ? availVeh?.id : undefined)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Move to {nextStage}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
