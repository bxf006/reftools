"""Generate the checked-in browser data. Run only when intentionally updating it."""
import hashlib
import json
import math
from properties import ROOT, VERSION, MIN_T, FLUIDS, state, snapshot, EnvelopeSolver
import CoolProp

def regular_curve(a, q, tc):
    ts = [MIN_T+i*.1 for i in range(math.floor((tc-MIN_T)*10)+1)]
    # Resolve curvature near the pure/pseudo-pure critical limit.
    ts += [tc-d for d in [1, .5, .2, .1, .05, .02, .01, .005, .002, .001, .0001, .00001]]
    points = [snapshot(a, q, t) for t in sorted(set(ts)) if t < tc-1e-8]
    points.append([tc, a.p_critical()])
    return points

def mixture_curves(solver):
    e = solver.env
    curves = {}
    audits = {'refined_nodes': 0, 'native_nodes': 0, 'critical_inner_density_interval': [4900, 5250],
              'maximum_equilibrium_residual': 0.0}
    for q, key in [(0, 'bubble'), (1, 'dew')]:
        a = state('R454C.mix')
        low = [snapshot(a, q, MIN_T+i*.1) for i in range(1101)]  # -40 through 70 C
        at_join = snapshot(a, q, 70)
        # Extract density of the bulk-composition phase at the join.
        import CoolProp.CoolProp as CP
        density = a.saturated_vapor_keyed_output(CP.iDmolar) if q else a.saturated_liquid_keyed_output(CP.iDmolar)
        rho_low, rho_high = (density, 4900) if q else (5250, density)
        samples = []
        count = math.ceil((rho_high-rho_low)/5)
        for i in range(count+1):
            rho = rho_low+(rho_high-rho_low)*i/count
            solved = solver.solve(rho)
            if solved['q'] != q:
                raise RuntimeError('Wrong branch in mixture refinement')
            samples.append((rho, [solved['t'], solved['p']]))
            audits['refined_nodes'] += 1
            audits['maximum_equilibrium_residual'] = max(audits['maximum_equilibrium_residual'], solved['residual'])
        if q == 0:
            # Include the actual pressure turning point, otherwise inverse
            # queries in the tiny interval above the largest sampled pressure
            # would falsely report out-of-range despite being physical.
            lo, hi = 5250.0, 5600.0
            ratio = (math.sqrt(5)-1)/2
            c, d = hi-ratio*(hi-lo), lo+ratio*(hi-lo)
            sc, sd = solver.solve(c), solver.solve(d)
            for _ in range(35):
                if sc['p'] > sd['p']:
                    hi, d, sd = d, c, sc
                    c = hi-ratio*(hi-lo); sc = solver.solve(c)
                else:
                    lo, c, sc = c, d, sd
                    d = lo+ratio*(hi-lo); sd = solver.solve(d)
            peak = sc if sc['p'] > sd['p'] else sd
            samples.append((peak['rho'], [peak['t'], peak['p']]))
        # Preserve native equilibrium nodes in the ill-conditioned critical core.
        # Their uncertainty is reported separately, never labeled independently validated.
        for i in range(len(e.T)):
            rho = e.rhomolar_vap[i]
            # Native near-critical tracing can step past the critical density
            # while still tagging the point Q=1. Exclude that post-critical
            # dew seed rather than creating an artificial extra root below Tc.
            if q == 1 and rho >= solver.rc:
                continue
            if 4900 < rho < 5250 and int(e.Q[i]) == q:
                samples.append((rho, [e.T[i]-273.15, e.p[i]]))
                audits['native_nodes'] += 1
        samples.sort(key=lambda v: v[0], reverse=not bool(q))
        high = [p for _, p in samples]
        high[0] = at_join
        high.append([solver.tc, solver.pc])
        curves[key] = low[:-1]+high
    return curves, audits

def main():
    result = {
        'schemaVersion': 1,
        'source': {'library': 'CoolProp', 'version': VERSION, 'backend': 'HEOS',
                   'revision': CoolProp.__gitrevision__,
                   'url': 'https://coolprop.org/',
                   'license': 'MIT',
                   'interpolation': '分段线性；在相包络上枚举交点，保留回折分支'},
        'defaults': {'fluid': 'R290', 'atmosphereKPa': 101.325, 'temperatureC': 20},
        'fluids': [],
    }
    for ident, name, desc, kind, composition in FLUIDS:
        print('Generating', ident, flush=True)
        a = state(name)
        tc, pc = a.T_critical()-273.15, a.p_critical()
        fluid = {'id': ident, 'name': desc, 'kind': kind, 'composition': composition,
                 'coolpropName': name, 'minTemperatureC': MIN_T,
                 'critical': {'temperatureC': tc, 'pressurePa': pc},
                 'temperatureMaxC': tc, 'curves': {}, 'notes': []}
        if ident == 'R454C':
            solver = EnvelopeSolver()
            fluid['curves'], fluid['generationAudit'] = mixture_curves(solver)
            fluid['notes'] = [
                '采用 CoolProp 8.1.0 新混合模型；与旧版模型及厂家旧版表格可能不同。',
                '临界附近存在回折，同一温度或压力可能有多个相包络交点。',
                '临界极近区保留原生相包络节点及模型临界极限点；该小段未获得独立插值误差界限，仅作趋势参考。',
            ]
            fluid['criticalReferenceOnlyAboveC'] = 87.5
        else:
            fluid['curves']['bubble' if kind == 'blend' else 'saturation'] = regular_curve(a, 0, tc)
            if kind == 'blend':
                fluid['curves']['dew'] = regular_curve(a, 1, tc)
                fluid['notes'] = ['采用 R410A 拟纯工质模型，临界参数与组分混合模型可能不同。']
        result['fluids'].append(fluid)
    encoded = json.dumps(result, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    output = ROOT/'data'
    output.mkdir(exist_ok=True)
    (output/'refrigerants.json').write_text(encoded+'\n', encoding='utf-8')
    (output/'refrigerants.js').write_text('/* Generated by scripts/generate_data.py; do not edit. */\nglobalThis.REFRIGERANT_DATA = '+encoded+';\n', encoding='utf-8')
    print('Data SHA-256:', hashlib.sha256((encoded+'\n').encode()).hexdigest(), flush=True)

if __name__ == '__main__':
    main()
