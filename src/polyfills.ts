// Chrome 74 (Android 10 WebView) 最小运行时兼容补丁

if (typeof String.prototype.replaceAll !== 'function') {
  Object.defineProperty(String.prototype, 'replaceAll', {
    value: function replaceAll(
      this: string,
      searchValue: string | RegExp,
      replaceValue: string | ((substring: string, ...args: any[]) => string)
    ): string {
      if (this == null) {
        throw new TypeError('String.prototype.replaceAll called on null or undefined');
      }
      if (searchValue instanceof RegExp) {
        if (!searchValue.global) {
          throw new TypeError('String.prototype.replaceAll called with a non-global RegExp argument');
        }
        return String(this).replace(searchValue, replaceValue as any);
      }
      const str = String(this);
      const search = String(searchValue);
      if (search === '') {
        if (typeof replaceValue === 'function') {
          let out = replaceValue('', 0, str);
          for (let i = 0; i < str.length; i++) {
            out += str[i] + replaceValue('', i + 1, str);
          }
          return out;
        }
        const escapedRep = String(replaceValue).replace(/\$/g, '$$$$');
        return str.replace(/(?:)/g, escapedRep);
      }
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return str.replace(new RegExp(escapedSearch, 'g'), replaceValue as any);
    },
    writable: true,
    configurable: true,
  });
}

if (typeof Object.hasOwn !== 'function') {
  Object.defineProperty(Object, 'hasOwn', {
    value: function hasOwn(obj: object, prop: PropertyKey): boolean {
      if (obj == null) {
        throw new TypeError('Cannot convert undefined or null to object');
      }
      return Object.prototype.hasOwnProperty.call(Object(obj), prop);
    },
    writable: true,
    configurable: true,
  });
}

if (typeof Array.prototype.at !== 'function') {
  Object.defineProperty(Array.prototype, 'at', {
    value: function at<T>(this: ArrayLike<T>, index: number): T | undefined {
      const len = this.length >>> 0;
      const n = Math.trunc(Number(index)) || 0;
      const k = n >= 0 ? n : len + n;
      if (k < 0 || k >= len) return undefined;
      return this[k];
    },
    writable: true,
    configurable: true,
  });
}
