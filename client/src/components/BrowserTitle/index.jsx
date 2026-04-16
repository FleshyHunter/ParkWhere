import { Helmet } from 'react-helmet-async';

function BrowserTitle({ title = '' }) {
    const displayTitle = title ? ` - ${title}` : '';
    return (
        <Helmet>
            <title>{`ParkWhere${displayTitle}`}</title>
        </Helmet>
    );
}

export default BrowserTitle;