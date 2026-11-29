/**
 * Reads literal values in publisher puzzle declarations without executing scripts.
 */
import ts from 'typescript'

/** Decodes JSON-like JavaScript literals without evaluating publisher code. */
export function literal(node) {
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal)
  if (ts.isObjectLiteralExpression(node))
    return Object.fromEntries(
      node.properties.map((prop) => {
        if (!ts.isPropertyAssignment(prop)) throw new Error('Unexpected publisher property')
        return [prop.name.text, literal(prop.initializer)]
      }),
    )
  if (ts.isStringLiteralLike(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) return -literal(node.operand)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  if (node.kind === ts.SyntaxKind.NullKeyword) return null
  throw new Error('Unknown publisher value ' + ts.SyntaxKind[node.kind])
}
