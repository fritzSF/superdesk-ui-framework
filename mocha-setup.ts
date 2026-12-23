import 'jsdom-global/register';
import Enzyme from 'enzyme';
import Adapter from 'enzyme-adapter-react-16';
import Module from 'module';
import * as path from 'path';

Enzyme.configure({adapter: new Adapter()});

// webpack turns these imports into URLs; node would try to run the file
require.extensions['.svg'] = (module) => {
    module.exports = 'image.svg';
};

// node resolves this package to its server build, which never computes a layout
const moduleLoader = Module as unknown as {
    _resolveFilename(request: string, ...rest: Array<unknown>): string;
};
const resolveFilename = moduleLoader._resolveFilename;

moduleLoader._resolveFilename = function (request, ...rest) {
    return request === 'react-resizable-panels'
        ? path.join(__dirname, 'node_modules/react-resizable-panels/dist/react-resizable-panels.browser.development.js')
        : resolveFilename.call(this, request, ...rest);
};
