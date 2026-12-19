import React,{useState} from "react";
import {useQuery,useMutation,useQueryClient} from "@tanstack/react-query";
import api from "../../services/api";

export default function HRPayroll(){
 const qc=useQueryClient();
 const now=new Date();
 const [month,setMonth]=useState(now.getMonth()+1);
 const [year,setYear]=useState(now.getFullYear());
 const payroll=useQuery({
  queryKey:["payroll",month,year],
  queryFn:async()=>{
   const runs=await api.get(`/payroll/runs?year=${year}&limit=24`).then(r=>r.data?.data||[]);
   const run=runs.find(item=>Number(item.month)===month&&Number(item.year)===year)||null;
   if(!run)return {run:null,records:[]};
   const records=await api.get(`/payroll/runs/${run.id}/payslips?limit=200`).then(r=>r.data?.data||[]);
   return {run,records};
  },
  retry:false
 });
 const run=payroll.data?.run||null;
 const records=payroll.data?.records||[];
 const process=useMutation({
  mutationFn:async()=>{
   let selectedRun=run;
   if(!selectedRun){
    selectedRun=(await api.post("/payroll/runs",{month,year})).data?.data;
   }
   if(["draft","processed"].includes(selectedRun.status)){
    await api.post(`/payroll/runs/${selectedRun.id}/process`);
   }
   return selectedRun;
  },
  onSuccess:()=>qc.invalidateQueries({queryKey:["payroll",month,year]})
 });
 const totalNet=records.reduce((sum,row)=>sum+(Number(row.net_salary)||0),0)/100;
 const published=records.filter(row=>row.is_published).length;
 const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
 const years=Array.from({length:7},(_,i)=>now.getFullYear()-3+i);
 const formatMoney=value=>(Number(value||0)/100).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 const canProcess=!run||["draft","processed"].includes(run.status);
 return(
 <div>
  <div className="page-header">
   <h1>💰 Payroll</h1>
   <p>Review and process monthly payroll runs</p>
   <div className="page-actions">
    <select className="form-control" style={{width:"auto"}} value={month} onChange={e=>setMonth(+e.target.value)}>{months.map((m,i)=><option key={i} value={i+1}>{m}</option>)}</select>
    <select className="form-control" style={{width:"auto"}} value={year} onChange={e=>setYear(+e.target.value)}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select>
    <button className="btn btn-primary" onClick={()=>process.mutate()} disabled={process.isPending||!canProcess}>
     {process.isPending?"Processing...":run?"Reprocess Payroll":"Create & Process Payroll"}
    </button>
   </div>
  </div>
  <div className="stats-row">
   <div className="stat-card"><div className="stat-icon blue">👥</div><div className="stat-info"><div className="label">Employees</div><div className="value">{records.length}</div></div></div>
   <div className="stat-card"><div className="stat-icon green">✅</div><div className="stat-info"><div className="label">Published Payslips</div><div className="value">{published}</div></div></div>
   <div className="stat-card"><div className="stat-icon yellow">⏳</div><div className="stat-info"><div className="label">Run Status</div><div className="value">{run?.status||"Not created"}</div></div></div>
   <div className="stat-card"><div className="stat-icon purple">💸</div><div className="stat-info"><div className="label">Total Net Payroll</div><div className="value">₹{totalNet.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}</div></div></div>
  </div>
  {payroll.isError&&<div className="card"><div className="empty-state"><div className="icon">🔗</div><h3>Payroll service unavailable</h3><p>Unable to load payroll runs from the backend.</p></div></div>}
  {!payroll.isLoading&&!payroll.isError&&(records.length===0?(
   <div className="card"><div className="empty-state"><div className="icon">💰</div><h3>{run?"No payslips in this run":`No payroll run for ${months[month-1]} ${year}`}</h3><p>{run?"Process the draft payroll run to generate payslips.":"Create and process a payroll run to generate payslips."}</p></div></div>
  ):(
   <div className="card" style={{padding:0}}>
    <div className="table-wrap">
     <table>
      <thead><tr><th>Employee</th><th>Department</th><th>Basic</th><th>Allowances</th><th>Deductions</th><th>Net Salary</th><th>Status</th></tr></thead>
      <tbody>
       {records.map(row=>{
        const allowances=(row.hra||0)+(row.da||0)+(row.ta||0)+(row.special_allowance||0)+(row.other_earnings||0);
        return(
         <tr key={row.id}>
          <td><div style={{fontWeight:500}}>{[row.employee?.first_name,row.employee?.last_name].filter(Boolean).join(" ")||"Employee"}</div></td>
          <td>{row.employee?.department?.name||""}</td>
          <td>₹{formatMoney(row.basic)}</td>
          <td style={{color:"var(--success)"}}>₹{formatMoney(allowances)}</td>
          <td style={{color:"var(--danger)"}}>₹{formatMoney(row.total_deductions)}</td>
          <td style={{fontWeight:700}}>₹{formatMoney(row.net_salary)}</td>
          <td><span className={`badge ${row.is_published?"badge-green":"badge-yellow"}`}>{row.is_published?"published":run?.status||"draft"}</span></td>
         </tr>
        );
       })}
      </tbody>
     </table>
    </div>
   </div>
  ))}
 </div>
 );
}
