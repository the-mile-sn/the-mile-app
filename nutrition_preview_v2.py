"""Read-only nutritional comparison matching the player option averaging rules."""
import math

KEYS=("kcal","protein_g","carbs_g","fat_g")

def average(options):
    if not options:
        return None
    total={key:0.0 for key in KEYS}
    for option in options:
        values=option.get("totals")
        if not isinstance(values,dict):
            return None
        for key in KEYS:
            try:
                value=float(str(values.get(key,"")).replace(",","."))
            except (ValueError,TypeError):
                return None
            if not math.isfinite(value) or value<0:
                return None
            total[key]+=value/len(options)
    return total

def free_estimate(meal):
    values=(meal or {}).get("nutrition")
    if not isinstance(values,dict):
        return None
    result={}
    for key in KEYS:
        if key not in values:
            return None
        value=values[key]
        if key!="kcal" and value is None:
            result[key]=None
        elif type(value) not in (int,float) or not math.isfinite(value) or value<0:
            return None
        else:
            result[key]=value
    return result

def add_nutrition(total,component):
    for key in KEYS:
        total[key]=None if total[key] is None or component[key] is None else total[key]+component[key]

def delta(current,alternative):
    if not current["complete"] or not alternative["complete"]:
        return None
    return {key:None if current["totals"][key] is None or alternative["totals"][key] is None
            else alternative["totals"][key]-current["totals"][key] for key in KEYS}

def totals(colors,plans,peri,day,meals,free_meals=None,dated_special_plans=None):
    if dated_special_plans is not None:
        dated = dated_special_plans.get(day, {})
        plans = dict(plans, general=dated.get("general_options", {}))
        free_meals = dated.get("free_meals", {})
    total={key:0.0 for key in KEYS}
    selected=0
    missing=[]
    for meal in meals:
        color=colors.get(meal)
        if not color or color=="none":
            continue
        avg=free_estimate((free_meals or {}).get(meal)) if color=="free" else average(plans.get(color,{}).get(meal,[]))
        if avg is None:
            missing.append(meal)
            continue
        selected+=1
        add_nutrition(total,avg)
    for item in peri:
        if item.get("event_date")!=day:
            continue
        avg=average(item.get("options") or [])
        if avg is None:
            missing.append("peri:"+str(item.get("event_id",""))+":"+str(item.get("phase","")))
            continue
        selected+=1
        add_nutrition(total,avg)
    return {"totals":total if selected and not missing else None,
            "complete":not missing and selected>0,
            "missing":missing,
            "components":selected}
