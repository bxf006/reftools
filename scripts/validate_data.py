"""Validate the actual shipped interpolation against inter-node EOS states.

The critical inner core of R454C is explicitly excluded from the independent
accuracy claim. Coverage and round-trip checks still include it. CI must not
silently drop failures or extrapolate missing intervals.
"""
import argparse
import hashlib
import json
import math
import random
from properties import ROOT, VERSION, FLUIDS, state, snapshot, EnvelopeSolver, intersections

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--write-report', action='store_true')
    args = parser.parse_args()
    raw = (ROOT/'data/refrigerants.json').read_bytes()
    data = json.loads(raw)
    assert data['source']['version'] == VERSION
    assert data['defaults'] == {'fluid':'R290','atmosphereKPa':101.325,'temperatureC':20}
    js = (ROOT/'data/refrigerants.js').read_text(encoding='utf-8')
    assert json.loads(js.split('globalThis.REFRIGERANT_DATA = ',1)[1].rstrip(';\n')) == data
    report = {
        'schemaVersion': 1, 'coolpropVersion': VERSION,
        'dataSHA256': hashlib.sha256(raw).hexdigest(),
        'method': 'Inter-node EOS checks plus density-parametrized VLE checks; all-intersection polyline inversion.',
        'limits': {'pressureRelativeMax': .001, 'temperatureAbsoluteMaxC': .02},
        'exclusions': ['R454C native critical inner core (bulk phase density 4900–5250 mol/m³): no independent interpolation error bound; trend reference only.'],
        'fluids': [],
    }
    total = 0
    rng = random.Random(29032)
    for fluid in data['fluids']:
        name = fluid['coolpropName']
        a = state(name)
        tc, pc = fluid['critical']['temperatureC'], fluid['critical']['pressurePa']
        assert abs(a.T_critical()-273.15-tc) < 1e-7
        assert abs(a.p_critical()-pc) < .01
        metrics = {'id':fluid['id'], 'nodes':0, 'independentChecks':0,
                   'maximumPressureRelativeError':0.0, 'maximumTemperatureErrorC':0.0,
                   'coverageChecks':0}
        def compare(phase, t, p):
            nonlocal total
            points = fluid['curves'][phase]
            ps = intersections(points, 0, t)
            ts = [v for v in intersections(points,1,p) if fluid['minTemperatureC']-1e-8 <= v <= tc+1e-8]
            assert ps and ts, (fluid['id'], phase, t, p, 'Missing intersection')
            pe = min(abs(v-p)/p for v in ps)
            te = min(abs(v-t) for v in ts)
            metrics['maximumPressureRelativeError'] = max(metrics['maximumPressureRelativeError'],pe)
            metrics['maximumTemperatureErrorC'] = max(metrics['maximumTemperatureErrorC'],te)
            assert pe <= report['limits']['pressureRelativeMax'], (fluid['id'],phase,t,'pressure error',pe)
            assert te <= report['limits']['temperatureAbsoluteMaxC'], (fluid['id'],phase,t,'temperature error',te)
            metrics['independentChecks'] += 1
            total += 1
        for phase, points in fluid['curves'].items():
            q = 1 if phase == 'dew' else 0
            metrics['nodes'] += len(points)
            assert points[0][0] == -40
            assert points[-1] == [tc,pc]
            assert all(math.isfinite(t) and math.isfinite(p) and p > 0 for t,p in points)
            for i in range(501):
                t = -40+(tc+40)*i/500
                ps = intersections(points,0,t)
                assert ps, (fluid['id'],phase,t,'Coverage gap')
                for p in ps:
                    assert min(abs(v-t) for v in intersections(points,1,p)) < 1e-5
                metrics['coverageChecks'] += 1
            # Every regular-grid midpoint plus random off-grid points. The native
            # direct QT path is used here, not the interpolation being tested.
            maximum = 70 if fluid['id'] == 'R454C' else tc
            temperatures = [(left[0]+right[0])/2 for left,right in zip(points,points[1:]) if left[0] < right[0] and right[0] <= maximum]
            temperatures += [-40,20]+[rng.uniform(-40, maximum-1e-6) for _ in range(100)]
            for t in temperatures:
                _, p = snapshot(a,q,t)
                compare(phase,t,p)
        if fluid['id'] == 'R454C':
            solver = EnvelopeSolver()
            # Densities are deliberately offset from the generator's 5 mol/m³
            # grid. Fugacity equality and pressure equality are solved afresh.
            for lo,hi,phase in [(1700,4895,'dew'),(5255,9500,'bubble')]:
                for i in range(180):
                    rho = lo+(hi-lo)*(i+.371)/180
                    solved=solver.solve(rho)
                    t,p=solved['t'],solved['p']
                    if 70 < t <= tc:
                        compare(phase,t,p)
            metrics['criticalCoreIndependentlyBounded'] = False
        report['fluids'].append(metrics)
        print(json.dumps(metrics,ensure_ascii=False),flush=True)
    report['independentChecks'] = total
    report['status'] = 'passed_with_documented_critical_core_exclusion'
    if args.write_report:
        (ROOT/'data/validation-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    else:
        stored=json.loads((ROOT/'data/validation-report.json').read_text(encoding='utf-8'))
        assert stored['dataSHA256'] == report['dataSHA256'], 'Stale validation report; regenerate with --write-report'
    print(f'Passed {total} independent interpolation checks; R454C critical-core exclusion is documented.',flush=True)

if __name__ == '__main__':
    main()
