import {timeLabel} from "./studio-schedule.mjs";
import {clockValue,sessionMinutes,durationFor} from "./photo-schedule.mjs";

export function enableTimes(form){
  const pack=form.elements.namedItem("package");
  const length=form.elements.sessionMinutes;
  const groups=[...form.querySelectorAll(".session-date")];
  const checks=new Map();
  function configure(){
    const fixed=sessionMinutes[pack.value];
    length.closest("label").hidden=!!fixed;
    length.disabled=!!fixed;
    form.querySelector("#length-note").textContent=fixed ? "Checking "+fixed+" minutes for this package." : "Choose the time you expect to need for your quote.";
  }
  async function refresh(group){
    const date=group.querySelector('input[type="date"]');
    const value=group.querySelector("select");
    const message=group.querySelector('[role="status"]');
    const retry=group.querySelector(".retry-times");
    const grid=group.querySelector(".session-slots");
    checks.get(group)?.abort();
    const controller=new AbortController();
    checks.set(group,controller);
    grid.replaceChildren();
    value.replaceChildren(new Option("",""));
    retry.hidden=true;
    date.setCustomValidity("");
    message.textContent="";
    if (!date.value || !date.validity.valid) return;
    const day=date.value;
    const duration=durationFor(pack.value,length.value);
    date.setCustomValidity("Please wait for the availability check.");
    message.textContent="Checking availability…";
    const timer=setTimeout(()=>controller.abort(),13000);
    try {
      const params=new URLSearchParams({date:day,package:pack.value,minutes:duration});
      const r=await fetch("/api/studio/photography?"+params,{cache:"no-store",signal:controller.signal});
      const result=await r.json();
      if (checks.get(group)!==controller) return;
      if(!r.ok || result.day!==day || result.duration!==duration ||
        !Array.isArray(result.choices) || !Array.isArray(result.starts) ||
        !result.choices.every(m=>Number.isInteger(m)&&m>=480&&m+duration<=1200&&m%30===0) ||
        !result.starts.every(m=>result.choices.includes(m))) throw Error(String(r.status));
      const open=new Set(result.starts);
      const note=open.size ? "Choose a start time." : "No openings for this session. Choose another date or clear it.";
      message.textContent=note;
      date.setCustomValidity(note);
      retry.hidden=false;
      for (const minute of result.choices){
        const button=document.createElement("button");
        button.type="button";
        button.disabled=!open.has(minute);
        const label=timeLabel(minute);
        button.textContent=label;
        const state=document.createElement("small");
        state.textContent=button.disabled?"Busy":"Available";
        button.append(state);
        if(!button.disabled){
          button.setAttribute("aria-pressed","false");
          button.onclick=()=>{
            grid.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed","false");
            button.setAttribute("aria-pressed","true");
            const range=label+" – "+timeLabel(minute+duration)+" Pacific";
            value.replaceChildren(new Option(range,clockValue(minute),true,true));
            date.setCustomValidity("");
            message.textContent=range;
          };
        }
        grid.append(button);
      }
    } catch(error){
      if(checks.get(group)!==controller) return;
      message.textContent=error.message==="429"?"Please wait a minute and retry.":"Availability unavailable. Retry or clear the date for a flexible inquiry.";
      date.setCustomValidity(message.textContent);
      retry.hidden=false;
    } finally {clearTimeout(timer)}
  }
  function update(){
    configure();
    groups.forEach(refresh);
  }
  for(const group of groups){
    group.querySelector("input").addEventListener("change",()=>refresh(group));
    group.querySelector(".retry-times").onclick=()=>refresh(group);
  }
  for(const field of [pack,length,form.elements.service]) field.addEventListener("change",update);
  form.addEventListener("reset",()=>queueMicrotask(update));
  form.addEventListener("refresh-times",update);
  update();
}
