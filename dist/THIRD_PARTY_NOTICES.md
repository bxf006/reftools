# Third-party data and software

## CoolProp 8.1.0

The thermodynamic data were calculated using CoolProp 8.1.0 (HEOS). CoolProp
is an open-source thermophysical-property library licensed under the MIT
license. Its unmodified license notice is retained in `LICENSES/CoolProp-MIT.txt`.

- Project: https://github.com/CoolProp/CoolProp
- Documentation: https://coolprop.org/
- Python package: https://pypi.org/project/CoolProp/8.1.0/
- The source revision used for tabulation is recorded in `data/refrigerants.json`.

Reference: Bell, I. H., Wronski, J., Quoilin, S., and Lemort, V. (2014).
Pure and Pseudo-pure Fluid Thermophysical Property Evaluation and the Open-Source
Thermophysical Property Library CoolProp. Industrial & Engineering Chemistry
Research, 53(6), 2498–2508. https://doi.org/10.1021/ie4033999

This project is not an official CoolProp product. It does not bundle REFPROP,
REFPROP fluid files, manufacturer charts, or their logos. The browser edition
contains generated numeric data and project JavaScript, not the CoolProp binary.

## NumPy

The data-generation and validation environment uses NumPy, under its BSD-3-Clause
license. NumPy is installed from the public package registry when these scripts
are run. Its code is not included in the browser edition or project ZIP.

## Browser assets

The interface, stylesheet, SVG icon and chart rendering are project source code.
No third-party fonts, images, JavaScript UI frameworks or charting binaries are
loaded at runtime.
