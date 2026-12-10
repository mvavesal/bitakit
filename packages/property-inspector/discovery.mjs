/**
 * The inspector's five kinds are browser files: a plugin puts each one in
 * `contributions/<directory>/<name>.ts(x)`. The id is `<plugin>.<file name>`.
 */
export default function discovery() {
  const kind = (name, normalize) => ({
    name,
    directory: name,
    from: '@bitakit/property-inspector',
    normalize,
  });
  return [
    kind('inspectors', 'discoverInspectors'),
    kind('inspector-sections', 'discoverInspectorSections'),
    kind('inspector-editors', 'discoverInspectorEditors'),
    kind('inspector-value-types', 'discoverInspectorValueTypes'),
    kind('inspector-validators', 'discoverInspectorValidators'),
  ];
}
