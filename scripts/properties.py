"""Versioned thermodynamic source and a density-parametrized binary VLE solver.

The published site never loads Python. Near a mixture critical point, use the
native phase envelope rather than blind QT flashes, which can converge to a
trivial equal-density root. No failed temperature intervals are extrapolated.
"""
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if (ROOT / '.deps').exists():
    sys.path.insert(0, str(ROOT / '.deps'))
import numpy as np
import CoolProp
import CoolProp.CoolProp as CP

VERSION = '8.1.0'
MIN_T = -40.0
FLUIDS = [
    ('R290', 'Propane', '丙烷', 'pure', 'R290 / Propane'),
    ('R32', 'R32', '二氟甲烷', 'pure', 'R32'),
    ('R410A', 'R410A', '近共沸混合冷媒', 'blend', 'R32 / R125 · 50 / 50 wt%'),
    ('R134a', 'R134a', '四氟乙烷', 'pure', 'R134a'),
    ('R454C', 'R454C.mix', '非共沸混合冷媒', 'blend', 'R32 / R1234yf · 21.5 / 78.5 wt%'),
]

def state(name):
    if CoolProp.__version__ != VERSION:
        raise RuntimeError(f'Requires CoolProp {VERSION}, found {CoolProp.__version__}')
    return CP.AbstractState('HEOS', name)

def snapshot(a, q, t):
    if a.fluid_names() == ['R410A']:
        # This pseudo-pure model defines p_sat with its published ancillary.
        # Evaluating it directly avoids an unnecessary density flash, which may
        # fail near Tc even when only saturation pressure is requested.
        p = a.saturation_ancillary(CP.iP, q, CP.iT, t + 273.15)
    else:
        a.update(CP.QT_INPUTS, q, t + 273.15)
        p = a.p()
    if not math.isfinite(p) or p <= 0:
        raise ValueError(f'Invalid saturation pressure at {t}')
    return [float(t), float(p)]

class EnvelopeSolver:
    """Refine CoolProp envelope nodes using equality of p and component fugacity.

    Fix the density of the phase whose composition is the overall composition.
    Solve T, the incipient-phase density ratio, and its composition. Deflation
    by (density ratio - 1) discourages the trivial identical-phase solution.
    The ill-conditioned innermost critical region is deliberately left to the
    original CoolProp envelope and its explicitly recorded critical limit.
    """
    def __init__(self):
        self.a = state('R454C.mix')
        self.tc = self.a.T_critical() - 273.15
        self.pc = self.a.p_critical()
        self.rc = self.a.rhomolar_critical()
        self.a.build_phase_envelope('veryfine')
        self.env = self.a.get_phase_envelope_data()
        self.z = self.a.get_mole_fractions()[0]
        self.bulk = CP.AbstractState('HEOS', 'R32&R1234yf')
        self.inc = CP.AbstractState('HEOS', 'R32&R1234yf')
        self.bulk.set_mole_fractions([self.z, 1-self.z])
        for a in (self.bulk, self.inc):
            a.specify_phase(CP.iphase_gas)  # Direct (rho,T) evaluation; no PT root selection.

    def solve(self, rho):
        e = self.env
        i = min(range(len(e.T)), key=lambda i: abs(e.rhomolar_vap[i]-rho))
        order = sorted(range(len(e.T)), key=lambda j: e.rhomolar_vap[j])
        densities = [e.rhomolar_vap[j] for j in order]
        def interp(values):
            return float(np.interp(rho, densities, [values[j] for j in order]))
        ratio = interp(e.rhomolar_liq) / rho
        v = np.array([interp(e.T), ratio, (interp(e.x[0])-self.z)/(ratio-1)])
        def residual(v):
            t, r, w = v
            x = self.z+w*(r-1)
            if not (250 < t < 400 and r > 0 and 0 < x < 1 and abs(r-1) > 1e-8):
                raise ValueError('Invalid VLE iterate')
            self.inc.set_mole_fractions([x, 1-x])
            self.bulk.update(CP.DmolarT_INPUTS, rho, t)
            self.inc.update(CP.DmolarT_INPUTS, rho*r, t)
            return np.array([
                (self.inc.p()-self.bulk.p()) / 4e6,
                math.log(self.inc.fugacity(0)/self.bulk.fugacity(0)),
                math.log(self.inc.fugacity(1)/self.bulk.fugacity(1)),
            ]) / (r-1)
        for _ in range(35):
            res = residual(v)
            if max(abs(res)) < 1e-10:
                break
            jac = np.column_stack([
                (residual(v+np.eye(3)[j]*eps)-residual(v-np.eye(3)[j]*eps))/(2*eps)
                for j, eps in enumerate([1e-4, 1e-5, 1e-6])
            ])
            delta = np.linalg.solve(jac, -res)
            for damping in [1, .5, .25, .125, .0625, .03125, .015625]:
                try:
                    trial = v+delta*damping
                    if np.linalg.norm(residual(trial)) < np.linalg.norm(res):
                        v = trial
                        break
                except (ValueError, OverflowError):
                    pass
            else:
                if max(abs(res)) < 1e-8:
                    break
                raise ValueError(f'VLE iteration did not descend at rho={rho}; residual={res}')
        else:
            raise ValueError(f'VLE iteration did not converge at rho={rho}')
        res = residual(v)
        q = 1 if v[1] > 1 else 0
        # Stay on the same physical branch as the native envelope seed.
        if abs(v[1]-1) < .01 or q != int(e.Q[i]):
            raise ValueError('Near-trivial or wrong-branch VLE root')
        return {
            'rho': float(rho), 't': float(v[0]-273.15),
            'p': float(self.bulk.p()), 'q': q,
            'residual': float(max(abs(res))),
        }

def intersections(points, axis, value):
    """All polyline intersections; retain retrograde branches and deduplicate vertices."""
    results = []
    for a, b in zip(points, points[1:]):
        lo, hi = sorted([a[axis], b[axis]])
        tolerance = 1e-9 if axis == 0 else 1e-5
        if value < lo-tolerance or value > hi+tolerance:
            continue
        if abs(b[axis]-a[axis]) < 1e-14:
            continue
        f = min(1.0, max(0.0, (value-a[axis])/(b[axis]-a[axis])))
        answer = a[1-axis]+f*(b[1-axis]-a[1-axis])
        if not any(abs(answer-prev) < (1e-6 if axis == 0 else 1e-8) for prev in results):
            results.append(float(answer))
    return sorted(results)
